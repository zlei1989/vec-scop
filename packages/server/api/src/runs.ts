import { statSync } from 'node:fs';
import type { ZodType } from 'zod';
import {
  ClusterCoordinatesArtifactSchema,
  CombinedEmbeddingsArtifactSchema,
  CreateRunRequestSchema,
  HdbscanAssignmentsArtifactSchema,
  ML_DEVICE_DTYPE,
  ML_PROTOCOL_VERSION,
  RUN_DEFAULTS,
  RUN_MODEL_ID,
  RUN_STAGE_ORDER,
  RUN_TEXT_RULE,
  RunConfigSchema,
  ViewEmbeddingsArtifactSchema,
  ViewPreviewRequestSchema,
  ViewPreviewResponseSchema,
  VisualizationCoordinatesArtifactSchema,
  type CacheArtifactKind,
  type ClusterCoordinatesArtifact,
  type CombinedEmbeddingsArtifact,
  type CreateRunRequest,
  type HdbscanAssignmentsArtifact,
  type MlHealth,
  type RunConfig,
  type RunDetail,
  type RunMemberPreview,
  type RunModelInfo,
  type RunPoint,
  type RunRecord,
  type RunRuntime,
  type RunStage,
  type RunStageName,
  type RunViewArtifact,
  type RunViewDraft,
  type ViewEmbeddingsArtifact,
  type ViewPreviewRequest,
  type ViewPreviewResponse,
  type ViewPreviewSample,
  type VisualizationCoordinatesArtifact,
} from '@workbench/contracts';
import {
  MlClientError,
  buildViewText,
  cacheArtifactExists,
  cacheArtifactRelativePath,
  cacheKeyOf,
  clusteringCacheKey,
  combineWeightedVectors,
  combinedEmbeddingCacheKey,
  formatMlError,
  getCacheArtifactFile,
  getDataDir,
  getMlBaseUrl,
  listRunRecords,
  l2Norm,
  mlEmbed,
  mlHdbscan,
  mlHealth,
  mlLoadModel,
  mlUmap,
  newRunId,
  readCacheArtifact,
  readRun,
  readSnapshot,
  reductionCacheKey,
  snapshotContentDigest,
  viewEmbeddingCacheKey,
  visualizationCacheKey,
  writeCacheArtifact,
  writeRun,
} from '@workbench/core';
import { ServiceError } from './errors';

/**
 * 聚类运行编排。Next 服务端是唯一入口：
 * - 创建运行 → 后台串行执行 embed → reduce → cluster → visualize；
 * - 每个阶段先按缓存键查本地制品，命中时完全不调用计算服务；
 * - 失败时保存 failedStage 与可读原因，重试从失败阶段继续，已完成阶段直接复用；
 * - 运行记录与缓存制品都在 data/ 下，重启后仍可读取/重试。
 */

const SNAPSHOT_MIN_RECORDS = 3;
const REPRESENTATIVE_LIMIT = 5;
const NOISE_PREVIEW_LIMIT = 20;
const PREVIEW_TEXT_LENGTH = 180;
const nowIso = (): string => new Date().toISOString();

/** ---------- 阶段与运行记录的小工具 ---------- */

function newStages(): RunStage[] {
  return RUN_STAGE_ORDER.map((name) => ({
    name,
    status: 'pending',
    progress: 0,
    detail: null,
    error: null,
    startedAt: null,
    finishedAt: null,
    durationMs: null,
    cacheHit: false,
    cacheKey: null,
  }));
}

function stageOf(run: RunRecord, name: RunStageName): RunStage {
  const stage = run.stages.find((candidate) => candidate.name === name);
  if (!stage) throw new Error(`运行记录缺少阶段：${name}`);
  return stage;
}

const STAGE_LABELS: Record<RunStageName, string> = {
  embed: '本地嵌入',
  reduce: 'UMAP 聚类降维',
  cluster: 'HDBSCAN 聚类',
  visualize: '二维展示 UMAP',
};

function persist(run: RunRecord): void {
  run.updatedAt = nowIso();
  run.revision += 1;
  writeRun(run);
}

function addWarning(run: RunRecord, message: string): void {
  if (!run.warnings.includes(message)) run.warnings.push(message);
}

function beginStage(run: RunRecord, name: RunStageName, detail: string): void {
  const stage = stageOf(run, name);
  stage.status = 'running';
  stage.progress = 0;
  stage.detail = detail;
  stage.error = null;
  stage.startedAt = nowIso();
  stage.finishedAt = null;
  stage.durationMs = null;
  stage.cacheHit = false;
  stage.cacheKey = null;
  persist(run);
}

function finishStage(
  run: RunRecord,
  name: RunStageName,
  options: { cacheKey: string; cacheHit: boolean },
): void {
  const stage = stageOf(run, name);
  const time = nowIso();
  stage.status = 'completed';
  stage.progress = 1;
  stage.detail = null;
  stage.error = null;
  stage.cacheKey = options.cacheKey;
  stage.cacheHit = options.cacheHit;
  stage.finishedAt = time;
  stage.durationMs = stage.startedAt
    ? Math.max(0, Date.parse(time) - Date.parse(stage.startedAt))
    : 0;
  if (!stage.startedAt) stage.startedAt = time;
}

function markSkippedCompletedStage(run: RunRecord, name: RunStageName): void {
  const stage = stageOf(run, name);
  if (!stage.cacheHit) {
    stage.cacheHit = true;
    persist(run);
  }
}

function describeError(error: unknown): string {
  if (error instanceof MlClientError) return formatMlError(error);
  if (error instanceof Error) return error.message;
  return String(error);
}

/** ---------- 缓存制品读取 ---------- */

function readTypedCache<T>(
  cacheKey: string,
  kind: CacheArtifactKind,
  schema: ZodType<T>,
): T | null {
  try {
    const raw = readCacheArtifact(cacheKey, kind);
    if (raw === null) return null;
    const parsed = schema.safeParse(raw);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function loadTypedArtifact<T>(
  cacheKey: string,
  kind: CacheArtifactKind,
  schema: ZodType<T>,
  label: string,
): T {
  let raw: unknown;
  try {
    raw = readCacheArtifact(cacheKey, kind);
  } catch (error) {
    throw new Error(
      `本地${label}制品无法读取（cache/${kind}/${cacheKey}.json）：${error instanceof Error ? error.message : String(error)}。请重试先前阶段或新建运行。`,
    );
  }
  if (raw === null) {
    throw new Error(`本地${label}制品缺失（cache/${kind}/${cacheKey}.json）。请重试先前阶段或新建运行。`);
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new Error(
      `本地${label}制品格式无效（${issue?.path.join('.') ?? '(root)'}：${issue?.message ?? '格式错误'}）。请重试先前阶段或新建运行。`,
    );
  }
  return parsed.data;
}

function artifactByteSize(kind: CacheArtifactKind, cacheKey: string): number {
  try {
    return statSync(getCacheArtifactFile(kind, cacheKey)).size;
  } catch {
    return 0;
  }
}

function artifactExists(kind: CacheArtifactKind, cacheKey: string): boolean {
  try {
    return cacheArtifactExists(cacheKey, kind);
  } catch {
    return false;
  }
}

function embedStageHealthy(run: RunRecord): boolean {
  const { artifacts, config } = run;
  if (!artifacts.combined) return false;
  if (!artifactExists('combined-embeddings', artifacts.combined.cacheKey)) return false;
  for (const view of config.views) {
    const entry = artifacts.views.find((candidate) => candidate.viewId === view.id);
    if (!entry) return false;
    if (view.weight === 0) {
      if (!entry.skipped) return false;
      continue;
    }
    if (entry.skipped || !entry.cacheKey || !artifactExists('view-embeddings', entry.cacheKey)) {
      return false;
    }
  }
  return true;
}

function reductionStageHealthy(run: RunRecord): boolean {
  return (
    run.artifacts.reduction !== null &&
    artifactExists('cluster-coordinates', run.artifacts.reduction.cacheKey)
  );
}

function clusterStageHealthy(run: RunRecord): boolean {
  return (
    run.artifacts.clustering !== null &&
    artifactExists('hdbscan-assignments', run.artifacts.clustering.cacheKey)
  );
}

function visualizeStageHealthy(run: RunRecord): boolean {
  return (
    run.artifacts.visualization !== null &&
    artifactExists('visualization-coordinates', run.artifacts.visualization.cacheKey)
  );
}

/** ---------- 计算服务健康与配置校验 ---------- */

function modelHint(health: MlHealth): string {
  return `请检查 LABELING_MODEL_PATH 是否指向包含 Qwen3-Embedding-0.6B 权重与分词器文件的本地目录（计算服务当前指向：${health.model.path}），然后重启 pnpm dev:ml。`;
}

function validateHealthForConfig(health: MlHealth, config: RunConfig): void {
  if (health.protocolVersion !== ML_PROTOCOL_VERSION) {
    throw new MlClientError(
      'PROTOCOL_MISMATCH',
      `本地计算服务协议版本 ${health.protocolVersion} 与应用要求的 ${ML_PROTOCOL_VERSION} 不一致。`,
      '请更新并重启本地计算服务（pnpm dev:ml），确保服务与应用来自同一份代码。',
    );
  }
  if (!health.ok || !health.model.exists || !health.model.weightsSha256) {
    const problems = health.problems.join('；') || '本地模型不可用或权重指纹无法计算';
    throw new MlClientError('MODEL_UNAVAILABLE', `本地嵌入模型不可用：${problems}。`, modelHint(health));
  }
  if (health.model.id !== config.model.id) {
    throw new MlClientError(
      'MODEL_MISMATCH',
      `本地计算服务报告的模型是「${health.model.id}」，但运行配置要求「${config.model.id}」。`,
      '请确认 LABELING_MODEL_PATH 指向 Qwen3-Embedding-0.6B（不是生成式 Qwen3-0.6B）。',
    );
  }
  if (config.model.device === 'cuda' && !health.cuda.available) {
    throw new MlClientError(
      'CUDA_UNAVAILABLE',
      `所选设备 CUDA 当前不可用（torch ${health.cuda.torchVersion} 未检测到可用 CUDA 设备）。`,
      '请检查 NVIDIA 驱动与 CUDA 安装；或者在新建运行中明确选择 CPU（同一份本地模型、float32、速度较慢）。系统不会静默切换设备或改用远程服务。',
    );
  }
}

function runtimeFromHealth(health: MlHealth): RunRuntime {
  return { serviceVersion: health.serviceVersion, libraries: health.libraries };
}

function modelInfoFromHealth(health: MlHealth, config: RunConfig): RunModelInfo {
  if (!health.model.weightsSha256) {
    throw new MlClientError('MODEL_UNAVAILABLE', '本地嵌入模型缺少权重指纹。', modelHint(health));
  }
  return {
    id: RUN_MODEL_ID,
    device: config.model.device,
    dtype: config.model.dtype,
    dimension: health.model.dimension,
    maxSeqLength: health.model.maxSeqLength,
    weightsSha256: health.model.weightsSha256,
    batchSize: config.model.batchSize,
    maxCharsPerView: config.model.maxCharsPerView,
    serviceVersion: health.serviceVersion,
  };
}

function requireRuntime(run: RunRecord): RunRuntime {
  if (!run.runtime) {
    throw new Error('运行缺少计算服务运行时信息（嵌入阶段尚未完成）。请重试嵌入阶段。');
  }
  return run.runtime;
}

/** 让计算服务确认模型加载状态；失败会以可读的 MlClientError 抛出。 */
async function ensureModelLoaded(run: RunRecord): Promise<void> {
  const response = await mlLoadModel({
    device: run.config.model.device,
    dtype: run.config.model.dtype,
  });
  if (response.model.loadedDevice !== run.config.model.device) {
    throw new MlClientError(
      'MODEL_LOAD_FAILED',
      `计算服务加载后的设备是 ${response.model.loadedDevice ?? '未知'}，不是配置要求的 ${run.config.model.device}。`,
      '请重启本地计算服务后重试；系统不会静默切换设备。',
    );
  }
}

/** ---------- 阶段 1：本地 Qwen 嵌入（每个视角 L2 归一化）与加权合并 ---------- */

function viewArtifactStats(artifact: ViewEmbeddingsArtifact): {
  missingCount: number;
  truncatedCount: number;
} {
  let missingCount = 0;
  let truncatedCount = 0;
  for (let index = 0; index < artifact.lineNumbers.length; index += 1) {
    if (artifact.missing[index]) missingCount += 1;
    if (artifact.charTruncated[index] || artifact.tokenTruncated[index]) truncatedCount += 1;
  }
  return { missingCount, truncatedCount };
}

async function runEmbedStage(run: RunRecord): Promise<void> {
  const stage = stageOf(run, 'embed');
  if (stage.status === 'completed' && embedStageHealthy(run)) {
    markSkippedCompletedStage(run, 'embed');
    return;
  }
  beginStage(run, 'embed', '检查本地计算服务与嵌入模型…');

  const health = await mlHealth();
  validateHealthForConfig(health, run.config);
  run.runtime = runtimeFromHealth(health);
  run.model = modelInfoFromHealth(health, run.config);
  const weightsSha = health.model.weightsSha256 as string;

  const snapshot = readSnapshot(run.snapshot.id);
  if (!snapshot) {
    throw new Error(`数据快照不存在：${run.snapshot.id}。请重新导入数据并新建运行。`);
  }
  const records = snapshot.records;
  const lineNumbers = records.map((record) => record.lineNumber);
  const lineNumbersKey = JSON.stringify(lineNumbers);
  const config = run.config;
  const maxChars = config.model.maxCharsPerView;
  const views = config.views;

  type ActiveView = {
    index: number;
    view: RunViewDraft & { id: string };
    built: ReturnType<typeof buildViewText>[];
    key: string;
  };
  const activeViews: ActiveView[] = [];
  const viewArtifacts: Array<RunViewArtifact | undefined> = views.map(() => undefined);
  const totalTexts = views
    .filter((view) => view.weight > 0)
    .reduce((sum, view) => sum + records.length, 0);
  let completedTexts = 0;
  let computedAny = false;
  let cachedAny = false;
  let modelReady = false;

  for (let index = 0; index < views.length; index += 1) {
    const view = views[index]!;
    const built = records.map((record) => buildViewText(record, view.fields, maxChars));
    const missingCount = built.filter((item) => item.missing).length;
    const charTruncated = built.map((item) => item.truncated);
    if (view.weight === 0) {
      viewArtifacts[index] = {
        viewId: view.id,
        skipped: true,
        cacheKey: null,
        path: null,
        dimension: null,
        recordCount: records.length,
        missingCount,
        truncatedCount: charTruncated.filter(Boolean).length,
      };
      continue;
    }
    const texts = built.map((item) => item.text);
    const key = viewEmbeddingCacheKey({
      serviceVersion: health.serviceVersion,
      modelId: health.model.id,
      weightsSha256: weightsSha,
      dimension: health.model.dimension,
      device: config.model.device,
      dtype: config.model.dtype,
      batchSize: config.model.batchSize,
      maxCharsPerView: maxChars,
      texts,
    });
    activeViews.push({ index, view, built, key });

    const cached = readTypedCache(key, 'view-embeddings', ViewEmbeddingsArtifactSchema);
    const cacheValid =
      cached !== null &&
      cached.cacheKey === key &&
      cached.lineNumbers.length === records.length &&
      JSON.stringify(cached.lineNumbers) === lineNumbersKey &&
      cached.vectors.length === records.length &&
      cached.dimension === health.model.dimension &&
      cached.missing.length === records.length &&
      cached.charTruncated.length === records.length &&
      cached.tokenTruncated.length === records.length &&
      cached.vectors.every((vector) => vector.length === cached.dimension);

    if (cacheValid) {
      cachedAny = true;
      const stats = viewArtifactStats(cached);
      viewArtifacts[index] = {
        viewId: view.id,
        skipped: false,
        cacheKey: key,
        path: cacheArtifactRelativePath('view-embeddings', key),
        dimension: cached.dimension,
        recordCount: records.length,
        ...stats,
      };
      completedTexts += records.length;
      stage.progress = totalTexts > 0 ? Math.min(1, completedTexts / totalTexts) : 1;
      stage.detail = `复用缓存：视角「${view.name}」的归一化嵌入（${records.length} 条）`;
      run.artifacts.views = viewArtifacts.filter((entry): entry is RunViewArtifact => entry !== undefined);
      persist(run);
      continue;
    }

    if (!modelReady) {
      stage.detail = '加载本地 Qwen3-Embedding-0.6B 模型…';
      persist(run);
      await ensureModelLoaded(run);
      modelReady = true;
    }

    const vectors: number[][] = [];
    const tokenCounts: number[] = [];
    const tokenTruncated: boolean[] = [];
    const batchSize = config.model.batchSize;
    for (let start = 0; start < texts.length; start += batchSize) {
      const chunkTexts = texts.slice(start, start + batchSize);
      const response = await mlEmbed({
        texts: chunkTexts,
        batchSize,
        device: config.model.device,
        dtype: config.model.dtype,
      });
      if (
        response.count !== chunkTexts.length ||
        response.vectors.length !== chunkTexts.length ||
        response.tokenCounts.length !== chunkTexts.length ||
        response.tokenTruncated.length !== chunkTexts.length
      ) {
        throw new Error(
          `计算服务返回的嵌入数量不一致（请求 ${chunkTexts.length} 条，返回 ${response.vectors.length} 条）。`,
        );
      }
      if (response.dimension !== health.model.dimension) {
        throw new Error(
          `计算服务返回的嵌入维度 ${response.dimension} 与模型维度 ${health.model.dimension} 不一致。`,
        );
      }
      for (const vector of response.vectors) {
        if (vector.length !== health.model.dimension) {
          throw new Error('计算服务返回了维度不一致的嵌入向量。');
        }
        const norm = l2Norm(vector);
        if (!Number.isFinite(norm) || Math.abs(norm - 1) > 1e-3) {
          throw new Error('计算服务返回的嵌入向量没有经过 L2 归一化，已拒绝作为聚类输入。');
        }
      }
      vectors.push(...response.vectors);
      tokenCounts.push(...response.tokenCounts);
      tokenTruncated.push(...response.tokenTruncated);
      completedTexts += chunkTexts.length;
      stage.progress = totalTexts > 0 ? Math.min(1, completedTexts / totalTexts) : 1;
      stage.detail = `嵌入视角「${view.name}」：${Math.min(texts.length, start + chunkTexts.length)}/${texts.length} 条`;
      persist(run);
    }
    computedAny = true;

    const tokenTruncatedCount = tokenTruncated.filter(Boolean).length;
    const artifactCandidate = {
      schemaVersion: 1 as const,
      kind: 'view-embeddings' as const,
      cacheKey: key,
      createdAt: nowIso(),
      textRule: RUN_TEXT_RULE,
      maxCharsPerView: maxChars,
      model: {
        id: RUN_MODEL_ID,
        weightsSha256: weightsSha,
        dimension: health.model.dimension,
        device: config.model.device,
        dtype: config.model.dtype,
        batchSize: config.model.batchSize,
        serviceVersion: health.serviceVersion,
      },
      lineNumbers,
      dimension: health.model.dimension,
      normalized: true as const,
      vectors,
      missing: built.map((item) => item.missing),
      charTruncated,
      tokenTruncated,
      tokenCounts,
    };
    const artifact = ViewEmbeddingsArtifactSchema.parse(artifactCandidate);
    const written = writeCacheArtifact(key, 'view-embeddings', artifact);
    viewArtifacts[index] = {
      viewId: view.id,
      skipped: false,
      cacheKey: key,
      path: written.path,
      dimension: health.model.dimension,
      recordCount: records.length,
      missingCount,
      truncatedCount: built.filter(
        (item, itemIndex) => item.truncated || tokenTruncated[itemIndex] === true,
      ).length,
    };
    if (tokenTruncatedCount > 0) {
      addWarning(
        run,
        `视角「${view.name}」有 ${tokenTruncatedCount} 条文本在分词后超过模型最大长度 ${health.model.maxSeqLength}，嵌入时按 token 截断并已逐行标记。可降低每个视角的最大字符数后新建运行。`,
      );
    }
    run.artifacts.views = viewArtifacts.filter(
      (entry): entry is RunViewArtifact => entry !== undefined,
    );
    persist(run);
  }

  run.artifacts.views = viewArtifacts.filter(
    (entry): entry is RunViewArtifact => entry !== undefined,
  );
  if (activeViews.length === 0) {
    throw new Error('至少一个视角的权重要大于 0 才能运行嵌入。');
  }

  const sourceKeys = activeViews.map((item) => item.key);
  const weights = activeViews.map((item) => item.view.weight);
  const combinedKey = combinedEmbeddingCacheKey({ sourceKeys, weights, lineNumbers });
  let combined = readTypedCache(combinedKey, 'combined-embeddings', CombinedEmbeddingsArtifactSchema);
  const combinedCacheValid =
    combined !== null &&
    combined.cacheKey === combinedKey &&
    combined.lineNumbers.length === lineNumbers.length &&
    JSON.stringify(combined.lineNumbers) === lineNumbersKey &&
    combined.vectors.length === records.length &&
    combined.vectorFormula === 'l2norm(concat_i(weight_i * l2norm(embed_i)))';

  if (combinedCacheValid) {
    cachedAny = true;
  } else {
    const artifacts = activeViews.map((item) =>
      loadTypedArtifact(item.key, 'view-embeddings', ViewEmbeddingsArtifactSchema, '视角嵌入'),
    );
    const merged = combineWeightedVectors(
      activeViews.map((item, index) => ({
        vectors: artifacts[index]!.vectors,
        weight: item.view.weight,
      })),
    );
    const candidate = {
      schemaVersion: 1 as const,
      kind: 'combined-embeddings' as const,
      cacheKey: combinedKey,
      createdAt: nowIso(),
      lineNumbers,
      dimension: merged.dimension,
      normalized: true as const,
      vectorFormula: 'l2norm(concat_i(weight_i * l2norm(embed_i)))' as const,
      sourceKeys,
      weights,
      partDimensions: artifacts.map((artifact) => artifact.dimension),
      vectors: merged.vectors,
    };
    combined = CombinedEmbeddingsArtifactSchema.parse(candidate);
    writeCacheArtifact(combinedKey, 'combined-embeddings', combined);
    computedAny = true;
  }

  const combinedArtifact = combined as CombinedEmbeddingsArtifact;
  run.artifacts.combined = {
    cacheKey: combinedKey,
    path: cacheArtifactRelativePath('combined-embeddings', combinedKey),
    recordCount: records.length,
    byteSize: artifactByteSize('combined-embeddings', combinedKey),
    dimension: combinedArtifact.dimension,
    viewIds: activeViews.map((item) => item.view.id),
    weights,
    vectorFormula: 'l2norm(concat_i(weight_i * l2norm(embed_i)))',
  };
  run.stats.combinedDimension = combinedArtifact.dimension;
  run.stats.recordCount = records.length;
  const embedStageKey = cacheKeyOf({
    kind: 'embed-stage',
    version: 1,
    contentDigest: run.snapshot.contentDigest,
    model: {
      id: health.model.id,
      weightsSha256: weightsSha,
      dimension: health.model.dimension,
      device: config.model.device,
      dtype: config.model.dtype,
      batchSize: config.model.batchSize,
      maxCharsPerView: maxChars,
      serviceVersion: health.serviceVersion,
    },
    views: activeViews.map((item) => ({ viewId: item.view.id, key: item.key, weight: item.view.weight })),
  });
  finishStage(run, 'embed', { cacheKey: embedStageKey, cacheHit: !computedAny && cachedAny });
  persist(run);
}

/** ---------- 阶段 2：UMAP 聚类降维（默认 10 维，可配置） ---------- */

function loadCombined(run: RunRecord): CombinedEmbeddingsArtifact {
  const ref = run.artifacts.combined;
  if (!ref) throw new Error('组合向量尚未生成，无法继续。请重试嵌入阶段。');
  const artifact = loadTypedArtifact(
    ref.cacheKey,
    'combined-embeddings',
    CombinedEmbeddingsArtifactSchema,
    '组合向量',
  );
  if (artifact.cacheKey !== ref.cacheKey || artifact.vectors.length !== ref.recordCount) {
    throw new Error('组合向量制品与运行记录不一致。请重试嵌入阶段或新建运行。');
  }
  return artifact;
}

function addReduceClampWarning(
  run: RunRecord,
  requested: RunConfig['umap'],
  effective: ClusterCoordinatesArtifact['effective'],
  count: number,
): void {
  if (
    effective.nNeighbors !== requested.nNeighbors ||
    effective.nComponents !== requested.nComponents
  ) {
    addWarning(
      run,
      `快照只有 ${count} 条参与记录，UMAP 聚类降维实际使用 n_neighbors=${effective.nNeighbors}、n_components=${effective.nComponents}（请求 ${requested.nNeighbors}/${requested.nComponents}，已在制品 effective 参数中记录）。`,
    );
  }
}

async function runReduceStage(run: RunRecord): Promise<void> {
  const stage = stageOf(run, 'reduce');
  if (stage.status === 'completed' && reductionStageHealthy(run)) {
    markSkippedCompletedStage(run, 'reduce');
    return;
  }
  beginStage(run, 'reduce', '准备 UMAP 聚类降维…');
  const combined = loadCombined(run);
  const runtime = requireRuntime(run);
  const config = run.config.umap;
  const count = combined.lineNumbers.length;
  const effectiveNeighbors = Math.min(config.nNeighbors, Math.max(2, count - 1));
  const effectiveComponents = Math.min(config.nComponents, Math.max(2, count - 1));
  if (effectiveComponents < 2) {
    throw new Error('参与聚类的记录太少（至少 3 条），无法进行 UMAP 聚类降维。');
  }
  const key = reductionCacheKey({
    combinedKey: combined.cacheKey,
    umap: {
      nNeighbors: effectiveNeighbors,
      minDist: config.minDist,
      nComponents: effectiveComponents,
      metric: config.metric,
      seed: run.config.seed,
    },
    umapVersion: runtime.libraries.umap,
    serviceVersion: runtime.serviceVersion,
  });

  const cached = readTypedCache(key, 'cluster-coordinates', ClusterCoordinatesArtifactSchema);
  const cacheValid =
    cached !== null &&
    cached.cacheKey === key &&
    cached.lineNumbers.length === count &&
    cached.coordinates.length === count &&
    cached.dimensions === effectiveComponents &&
    cached.coordinates.every((row) => row.length === cached.dimensions);
  if (cacheValid) {
    addReduceClampWarning(run, config, cached.effective, count);
    run.artifacts.reduction = {
      cacheKey: key,
      path: cacheArtifactRelativePath('cluster-coordinates', key),
      recordCount: count,
      byteSize: artifactByteSize('cluster-coordinates', key),
      dimensions: cached.dimensions,
      requested: config,
      effective: cached.effective,
    };
    finishStage(run, 'reduce', { cacheKey: key, cacheHit: true });
    persist(run);
    return;
  }

  const response = await mlUmap({
    vectors: combined.vectors,
    nNeighbors: effectiveNeighbors,
    minDist: config.minDist,
    nComponents: effectiveComponents,
    metric: config.metric,
    seed: run.config.seed,
  });
  if (
    response.coordinates.length !== count ||
    response.coordinates.some((row) => row.length !== effectiveComponents)
  ) {
    throw new Error('计算服务返回的 UMAP 坐标数量或维度与请求不一致。');
  }
  if (
    response.effective.nNeighbors !== effectiveNeighbors ||
    response.effective.nComponents !== effectiveComponents
  ) {
    throw new Error('计算服务返回的 UMAP 有效参数与请求不一致，已拒绝缓存结果。');
  }
  const artifact = ClusterCoordinatesArtifactSchema.parse({
    schemaVersion: 1,
    kind: 'cluster-coordinates',
    cacheKey: key,
    createdAt: nowIso(),
    lineNumbers: combined.lineNumbers,
    dimensions: effectiveComponents,
    coordinates: response.coordinates,
    requested: config,
    effective: response.effective,
    umapVersion: response.umapVersion,
  });
  writeCacheArtifact(key, 'cluster-coordinates', artifact);
  if (response.fallback) {
    addWarning(
      run,
      `UMAP 聚类降维的谱初始化失败，已自动使用随机初始化（effective.init=random）：${response.fallback}`,
    );
  }
  addReduceClampWarning(run, config, artifact.effective, count);
  run.artifacts.reduction = {
    cacheKey: key,
    path: cacheArtifactRelativePath('cluster-coordinates', key),
    recordCount: count,
    byteSize: artifactByteSize('cluster-coordinates', key),
    dimensions: artifact.dimensions,
    requested: config,
    effective: artifact.effective,
  };
  finishStage(run, 'reduce', { cacheKey: key, cacheHit: false });
  persist(run);
}

/** ---------- 阶段 3：HDBSCAN（只使用聚类空间坐标，-1 噪声单独保留） ---------- */

function loadReduction(run: RunRecord): ClusterCoordinatesArtifact {
  const ref = run.artifacts.reduction;
  if (!ref) throw new Error('UMAP 聚类坐标尚未生成，无法继续。请先重试降维阶段。');
  const artifact = loadTypedArtifact(
    ref.cacheKey,
    'cluster-coordinates',
    ClusterCoordinatesArtifactSchema,
    'UMAP 聚类坐标',
  );
  if (artifact.cacheKey !== ref.cacheKey || artifact.coordinates.length !== ref.recordCount) {
    throw new Error('UMAP 聚类坐标制品与运行记录不一致。请先重试降维阶段。');
  }
  return artifact;
}

function applyClusteringArtifact(
  run: RunRecord,
  key: string,
  artifact: HdbscanAssignmentsArtifact,
  cacheHit: boolean,
): void {
  const count = run.stats.recordCount;
  run.artifacts.clustering = {
    cacheKey: key,
    path: cacheArtifactRelativePath('hdbscan-assignments', key),
    recordCount: count,
    byteSize: artifactByteSize('hdbscan-assignments', key),
    clusterCount: artifact.clusterCount,
    noiseCount: artifact.noiseCount,
  };
  run.stats.clusterCount = artifact.clusterCount;
  run.stats.noiseCount = artifact.noiseCount;
  run.stats.noiseRatio = count > 0 ? artifact.noiseCount / count : 1;
  if (artifact.clusterCount === 0) {
    addWarning(
      run,
      `HDBSCAN 没有形成任何簇：全部 ${artifact.noiseCount} 条都是噪声（标签 -1）。噪声不是失败也不是标签；可调整 min_cluster_size / min_samples 后新建运行。`,
    );
  } else if (artifact.clusterCount === 1) {
    addWarning(run, 'HDBSCAN 只形成 1 个簇：聚类粒度可能过粗，可调整 min_cluster_size / min_samples 后新建运行。');
  }
  if (artifact.noiseCount > 0 && artifact.clusterCount > 0) {
    addWarning(
      run,
      `${artifact.noiseCount} 条记录被 HDBSCAN 标为噪声（-1），未归入任何簇；它们保留在噪声队列中，不是标签。`,
    );
  }
  finishStage(run, 'cluster', { cacheKey: key, cacheHit });
  persist(run);
}

async function runClusterStage(run: RunRecord): Promise<void> {
  const stage = stageOf(run, 'cluster');
  if (stage.status === 'completed' && clusterStageHealthy(run)) {
    markSkippedCompletedStage(run, 'cluster');
    return;
  }
  beginStage(run, 'cluster', '准备 HDBSCAN 聚类…');
  const reduction = loadReduction(run);
  const runtime = requireRuntime(run);
  const config = run.config.hdbscan;
  const count = reduction.lineNumbers.length;
  if (config.minClusterSize > count) {
    throw new Error(
      `min_cluster_size（${config.minClusterSize}）不能大于参与聚类的记录数（${count}）。请调整参数后新建运行。`,
    );
  }
  const key = clusteringCacheKey({
    reductionKey: reduction.cacheKey,
    hdbscan: config,
    sklearnVersion: runtime.libraries.scikitLearn,
    serviceVersion: runtime.serviceVersion,
  });
  const cached = readTypedCache(key, 'hdbscan-assignments', HdbscanAssignmentsArtifactSchema);
  const cacheValid = cached !== null && cached.cacheKey === key && cached.labels.length === count;
  if (cacheValid) {
    applyClusteringArtifact(run, key, cached, true);
    return;
  }

  const response = await mlHdbscan({
    coordinates: reduction.coordinates,
    minClusterSize: config.minClusterSize,
    minSamples: config.minSamples,
    clusterSelectionMethod: config.clusterSelectionMethod,
    clusterSelectionEpsilon: config.clusterSelectionEpsilon,
    allowSingleCluster: config.allowSingleCluster,
  });
  if (response.labels.length !== count || response.probabilities.length !== count) {
    throw new Error('计算服务返回的 HDBSCAN 标签/成员强度数量与记录数不一致。');
  }
  const clusterIds = new Set(response.labels.filter((label) => label >= 0));
  const noiseCount = response.labels.filter((label) => label === -1).length;
  if (
    response.labels.some((label) => !Number.isInteger(label) || label < -1) ||
    response.probabilities.some(
      (probability) => !Number.isFinite(probability) || probability < 0 || probability > 1,
    )
  ) {
    throw new Error('计算服务返回了非法的 HDBSCAN 标签或成员强度。');
  }
  if (response.clusterCount !== clusterIds.size || response.noiseCount !== noiseCount) {
    throw new Error('计算服务返回的 HDBSCAN 簇数/噪声数与标签不一致。');
  }
  const artifact = HdbscanAssignmentsArtifactSchema.parse({
    schemaVersion: 1,
    kind: 'hdbscan-assignments',
    cacheKey: key,
    createdAt: nowIso(),
    lineNumbers: reduction.lineNumbers,
    labels: response.labels,
    probabilities: response.probabilities,
    clusterCount: clusterIds.size,
    noiseCount,
    params: config,
    sklearnVersion: response.sklearnVersion,
  });
  writeCacheArtifact(key, 'hdbscan-assignments', artifact);
  applyClusteringArtifact(run, key, artifact, false);
}

/** ---------- 阶段 4：独立 2D UMAP（只用于展示，不参与 HDBSCAN） ---------- */

async function runVisualizeStage(run: RunRecord): Promise<void> {
  const stage = stageOf(run, 'visualize');
  if (stage.status === 'completed' && visualizeStageHealthy(run)) {
    markSkippedCompletedStage(run, 'visualize');
    return;
  }
  beginStage(run, 'visualize', '准备二维展示 UMAP…');
  const combined = loadCombined(run);
  const runtime = requireRuntime(run);
  const config = run.config.visualization;
  const count = combined.lineNumbers.length;
  const effectiveNeighbors = Math.min(config.nNeighbors, Math.max(2, count - 1));
  const key = visualizationCacheKey({
    combinedKey: combined.cacheKey,
    nNeighbors: effectiveNeighbors,
    minDist: config.minDist,
    metric: config.metric,
    seed: run.config.seed,
    umapVersion: runtime.libraries.umap,
    serviceVersion: runtime.serviceVersion,
  });
  const cached = readTypedCache(key, 'visualization-coordinates', VisualizationCoordinatesArtifactSchema);
  const cacheValid =
    cached !== null &&
    cached.cacheKey === key &&
    cached.lineNumbers.length === count &&
    cached.coordinates.length === count &&
    cached.coordinates.every((row) => row.length === 2);
  if (cacheValid) {
    if (cached.effective.nNeighbors !== config.nNeighbors) {
      addWarning(
        run,
        `快照只有 ${count} 条记录，二维展示 UMAP 实际使用 n_neighbors=${cached.effective.nNeighbors}（不影响聚类）。`,
      );
    }
    run.artifacts.visualization = {
      cacheKey: key,
      path: cacheArtifactRelativePath('visualization-coordinates', key),
      recordCount: count,
      byteSize: artifactByteSize('visualization-coordinates', key),
      dimensions: 2,
      requested: config,
      effective: cached.effective,
    };
    finishStage(run, 'visualize', { cacheKey: key, cacheHit: true });
    persist(run);
    return;
  }

  const response = await mlUmap({
    vectors: combined.vectors,
    nNeighbors: effectiveNeighbors,
    minDist: config.minDist,
    nComponents: 2,
    metric: config.metric,
    seed: run.config.seed,
  });
  if (
    response.coordinates.length !== count ||
    response.coordinates.some((row) => row.length !== 2) ||
    response.effective.nNeighbors !== effectiveNeighbors ||
    response.effective.nComponents !== 2
  ) {
    throw new Error('计算服务返回的二维展示坐标数量/维度与请求不一致。');
  }
  const artifact = VisualizationCoordinatesArtifactSchema.parse({
    schemaVersion: 1,
    kind: 'visualization-coordinates',
    cacheKey: key,
    createdAt: nowIso(),
    lineNumbers: combined.lineNumbers,
    dimensions: 2,
    coordinates: response.coordinates,
    requested: config,
    effective: response.effective,
    umapVersion: response.umapVersion,
  });
  writeCacheArtifact(key, 'visualization-coordinates', artifact);
  if (response.fallback) {
    addWarning(
      run,
      `二维展示 UMAP 的谱初始化失败，已自动使用随机初始化（effective.init=random）：${response.fallback}`,
    );
  }
  if (artifact.effective.nNeighbors !== config.nNeighbors) {
    addWarning(
      run,
      `快照只有 ${count} 条记录，二维展示 UMAP 实际使用 n_neighbors=${artifact.effective.nNeighbors}（不影响聚类）。`,
    );
  }
  run.artifacts.visualization = {
    cacheKey: key,
    path: cacheArtifactRelativePath('visualization-coordinates', key),
    recordCount: count,
    byteSize: artifactByteSize('visualization-coordinates', key),
    dimensions: 2,
    requested: config,
    effective: artifact.effective,
  };
  finishStage(run, 'visualize', { cacheKey: key, cacheHit: false });
  persist(run);
}

async function runStage(run: RunRecord, name: RunStageName): Promise<void> {
  switch (name) {
    case 'embed':
      await runEmbedStage(run);
      return;
    case 'reduce':
      await runReduceStage(run);
      return;
    case 'cluster':
      await runClusterStage(run);
      return;
    case 'visualize':
      await runVisualizeStage(run);
      return;
  }
}

/** ---------- 后台串行队列（globalThis 以便 Next dev 的模块重载不丢状态） ---------- */

interface RunnerState {
  active: Set<string>;
  queue: Array<{ id: string; resolve: () => void }>;
  running: boolean;
}

const RUNNER_KEY = Symbol.for('labeling-workbench.run-runner.v1');

function runnerState(): RunnerState {
  const holder = globalThis as unknown as Record<symbol, RunnerState | undefined>;
  let state = holder[RUNNER_KEY];
  if (!state) {
    state = { active: new Set<string>(), queue: [], running: false };
    holder[RUNNER_KEY] = state;
  }
  return state;
}

function kickRun(id: string): boolean {
  const state = runnerState();
  if (state.active.has(id)) return false;
  state.active.add(id);
  state.queue.push({ id, resolve: () => undefined });
  void pumpRunner(state);
  return true;
}

async function pumpRunner(state: RunnerState): Promise<void> {
  if (state.running) return;
  state.running = true;
  try {
    while (state.queue.length > 0) {
      const job = state.queue.shift()!;
      try {
        await executeRun(job.id);
      } catch (error) {
        console.error('[runs] 运行任务出现未捕获错误', error);
      } finally {
        state.active.delete(job.id);
        job.resolve();
      }
    }
  } finally {
    state.running = false;
  }
}

function markStageFailed(run: RunRecord, name: RunStageName, error: unknown): void {
  const stage = stageOf(run, name);
  const time = nowIso();
  stage.status = 'failed';
  stage.error = describeError(error);
  stage.detail = null;
  stage.finishedAt = time;
  stage.durationMs = stage.startedAt
    ? Math.max(0, Date.parse(time) - Date.parse(stage.startedAt))
    : null;
  run.status = 'failed';
  run.failedStage = name;
  run.error = stage.error;
  persist(run);
}

async function executeRun(id: string): Promise<void> {
  const run = readRun(id);
  if (!run) return;
  if (run.status === 'completed') return;
  run.status = 'running';
  run.failedStage = null;
  run.error = null;
  for (const stage of run.stages) {
    if (stage.status === 'running') {
      stage.status = 'pending';
      stage.progress = 0;
      stage.detail = null;
      stage.error = null;
      stage.startedAt = null;
      stage.finishedAt = null;
      stage.durationMs = null;
    }
  }
  persist(run);
  for (const name of RUN_STAGE_ORDER) {
    try {
      await runStage(run, name);
    } catch (error) {
      markStageFailed(run, name, error);
      return;
    }
  }
  run.status = 'completed';
  run.failedStage = null;
  run.error = null;
  persist(run);
}

/** ---------- 读取、路径对账与详情组装 ---------- */

function reconcileOrphanedRun(run: RunRecord): RunRecord {
  if (run.status !== 'queued' && run.status !== 'running') return run;
  if (runnerState().active.has(run.id)) return run;
  const interrupted =
    run.stages.find((stage) => stage.status === 'running') ??
    run.stages.find((stage) => stage.status !== 'completed' && stage.status !== 'failed');
  const name: RunStageName = interrupted?.name ?? 'embed';
  const time = nowIso();
  const message =
    '本地服务在运行过程中重启或任务被中断，运行没有继续。已完成阶段的结果仍保存在本地缓存中，可以点击「重试失败阶段」从失败处继续。';
  for (const stage of run.stages) {
    if (stage.status === 'running') {
      stage.status = 'failed';
      stage.error = message;
      stage.finishedAt = time;
      stage.durationMs = stage.startedAt
        ? Math.max(0, Date.parse(time) - Date.parse(stage.startedAt))
        : null;
    }
  }
  const target = stageOf(run, name);
  if (target.status !== 'completed') {
    target.status = 'failed';
    target.error = message;
    target.finishedAt = target.finishedAt ?? time;
  }
  run.status = 'failed';
  run.failedStage = name;
  run.error = message;
  persist(run);
  return run;
}

function previewFor(record: { data: Record<string, unknown>; rawJson: string } | undefined, run: RunRecord): string {
  if (!record) return '（数据快照不可用，无法显示成员预览）';
  const activeViews = run.config.views.filter((view) => view.weight > 0);
  const parts = activeViews
    .map((view) => buildViewText(record, view.fields, PREVIEW_TEXT_LENGTH).text)
    .filter((text) => text.length > 0);
  const combined = (parts.length > 0 ? parts.join(' ') : record.rawJson).replace(/\s+/g, ' ').trim();
  if (combined.length === 0) return '（空文本）';
  return combined.length > PREVIEW_TEXT_LENGTH
    ? `${combined.slice(0, PREVIEW_TEXT_LENGTH - 1)}…`
    : combined;
}

function buildRunDetail(run: RunRecord): RunDetail {
  const base: RunDetail = {
    ...run,
    points: [],
    clusters: [],
    noiseMembers: [],
    detailError: null,
  };
  if (!run.artifacts.visualization || !run.artifacts.clustering) {
    if (run.status === 'completed') {
      base.detailError = '运行已完成，但缺少可视化或聚类制品，无法展示散点。';
    }
    return base;
  }
  try {
    const visualization = VisualizationCoordinatesArtifactSchema.parse(
      readCacheArtifact(run.artifacts.visualization.cacheKey, 'visualization-coordinates'),
    );
    const clustering = HdbscanAssignmentsArtifactSchema.parse(
      readCacheArtifact(run.artifacts.clustering.cacheKey, 'hdbscan-assignments'),
    );
    const count = visualization.coordinates.length;
    if (
      clustering.labels.length !== count ||
      clustering.probabilities.length !== count ||
      clustering.lineNumbers.length !== count ||
      visualization.lineNumbers.length !== count ||
      visualization.lineNumbers.some((line, index) => line !== clustering.lineNumbers[index]) ||
      visualization.coordinates.some((row) => row.length !== 2)
    ) {
      throw new Error('聚类标签与二维坐标的记录数或行身份不一致');
    }
    const snapshot = readSnapshot(run.snapshot.id);
    const recordsByLine = new Map(snapshot?.records.map((record) => [record.lineNumber, record]) ?? []);
    const previewByLine = new Map<number, string>();
    const previewAt = (lineNumber: number): string => {
      const cached = previewByLine.get(lineNumber);
      if (cached !== undefined) return cached;
      const text = previewFor(recordsByLine.get(lineNumber), run);
      previewByLine.set(lineNumber, text);
      return text;
    };

    const points: RunPoint[] = [];
    for (let index = 0; index < count; index += 1) {
      const lineNumber = visualization.lineNumbers[index]!;
      const coordinate = visualization.coordinates[index]!;
      points.push({
        lineNumber,
        x: coordinate[0]!,
        y: coordinate[1]!,
        cluster: clustering.labels[index]!,
        probability: clustering.probabilities[index]!,
        preview: previewAt(lineNumber),
      });
    }

    const membersByCluster = new Map<number, number[]>();
    const noiseIndexes: number[] = [];
    for (let index = 0; index < count; index += 1) {
      const label = clustering.labels[index]!;
      if (label < 0) {
        noiseIndexes.push(index);
        continue;
      }
      const members = membersByCluster.get(label);
      if (members) members.push(index);
      else membersByCluster.set(label, [index]);
    }
    const memberPreview = (index: number): RunMemberPreview => ({
      lineNumber: visualization.lineNumbers[index]!,
      preview: previewAt(visualization.lineNumbers[index]!),
      probability: clustering.probabilities[index]!,
    });
    const byStrength = (left: number, right: number): number =>
      clustering.probabilities[right]! - clustering.probabilities[left]! ||
      visualization.lineNumbers[left]! - visualization.lineNumbers[right]!;

    const clusters = [...membersByCluster.entries()]
      .map(([clusterId, indexes]) => {
        const totalProbability = indexes.reduce(
          (sum, index) => sum + clustering.probabilities[index]!,
          0,
        );
        return {
          id: clusterId,
          size: indexes.length,
          meanProbability: indexes.length > 0 ? totalProbability / indexes.length : 0,
          representatives: [...indexes]
            .sort(byStrength)
            .slice(0, REPRESENTATIVE_LIMIT)
            .map(memberPreview),
        };
      })
      .sort((left, right) => right.size - left.size || left.id - right.id);
    base.clusters = clusters;
    base.noiseMembers = [...noiseIndexes]
      .sort(byStrength)
      .slice(0, NOISE_PREVIEW_LIMIT)
      .map(memberPreview);
    base.points = points;
  } catch (error) {
    base.detailError = `聚类制品读取失败：${error instanceof Error ? error.message : String(error)}`;
  }
  return base;
}

export function getRunDetail(id: string): RunDetail {
  const stored = readRun(id);
  if (!stored) throw new ServiceError('NOT_FOUND', `运行不存在：${id}`);
  const run = reconcileOrphanedRun(stored);
  return buildRunDetail(run);
}

export function listRuns(): RunRecord[] {
  return listRunRecords().map((run) => reconcileOrphanedRun(run));
}

/** ---------- 视角预览 ---------- */

export function previewRunViews(input: ViewPreviewRequest): ViewPreviewResponse {
  const parsed = ViewPreviewRequestSchema.parse(input);
  const snapshot = readSnapshot(parsed.snapshotId);
  if (!snapshot) throw new ServiceError('NOT_FOUND', `快照不存在：${parsed.snapshotId}`);
  const maxChars = parsed.maxCharsPerView ?? RUN_DEFAULTS.model.maxCharsPerView;
  const previewCount = parsed.previewCount ?? 3;
  const availableFields = new Set(snapshot.fields.map((field) => field.path));
  for (const view of parsed.views) {
    for (const field of view.fields) {
      if (!availableFields.has(field)) {
        throw new ServiceError('VALIDATION', `视角「${view.name}」选择了不存在的字段：${field}`);
      }
    }
  }
  const views = parsed.views.map((view, index) => {
    const missingByField = new Map(view.fields.map((field) => [field, 0]));
    let missingCount = 0;
    let truncatedCount = 0;
    const previews: ViewPreviewSample[] = [];
    for (const record of snapshot.records) {
      const built = buildViewText(record, view.fields, maxChars);
      if (built.missing) missingCount += 1;
      if (built.truncated) truncatedCount += 1;
      for (const field of built.missingFields) {
        missingByField.set(field, (missingByField.get(field) ?? 0) + 1);
      }
      if (previews.length < previewCount) {
        previews.push({
          lineNumber: record.lineNumber,
          text: built.text,
          rawLength: built.rawLength,
          missing: built.missing,
          truncated: built.truncated,
          missingFields: built.missingFields,
        });
      }
    }
    return {
      index,
      name: view.name,
      fields: view.fields,
      weight: view.weight,
      active: view.weight > 0,
      recordCount: snapshot.records.length,
      missingCount,
      truncatedCount,
      usable: snapshot.records.length > 0 && missingCount < snapshot.records.length,
      missingByField: view.fields.map((field) => ({
        field,
        missingCount: missingByField.get(field) ?? 0,
      })),
      previews,
    };
  });
  return ViewPreviewResponseSchema.parse({
    snapshotId: snapshot.id,
    recordCount: snapshot.records.length,
    maxCharsPerView: maxChars,
    textRule: RUN_TEXT_RULE,
    views,
  });
}

/** ---------- 创建与重试 ---------- */

function mergeDefined<T extends Record<string, unknown>>(defaults: T, patch: object | undefined): T {
  const merged: Record<string, unknown> = { ...defaults };
  if (patch) {
    for (const [key, value] of Object.entries(patch)) {
      if (value !== undefined) merged[key] = value;
    }
  }
  return merged as T;
}

function normalizedViews(drafts: readonly RunViewDraft[]): Array<RunViewDraft & { id: string }> {
  return drafts.map((view, index) => ({ ...view, id: `view_${index + 1}` }));
}

function buildConfig(
  snapshotId: string,
  parsed: CreateRunRequest,
  views: ReadonlyArray<RunViewDraft & { id: string }>,
): RunConfig {
  const device = parsed.model?.device ?? RUN_DEFAULTS.model.device;
  const dtype = parsed.model?.dtype ?? ML_DEVICE_DTYPE[device];
  const model = mergeDefined(
    { ...RUN_DEFAULTS.model, id: RUN_MODEL_ID, device, dtype },
    parsed.model,
  );
  const config = {
    snapshotId,
    views,
    seed: parsed.seed ?? RUN_DEFAULTS.seed,
    model,
    umap: mergeDefined({ ...RUN_DEFAULTS.umap }, parsed.umap),
    visualization: mergeDefined({ ...RUN_DEFAULTS.visualization }, parsed.visualization),
    hdbscan: mergeDefined({ ...RUN_DEFAULTS.hdbscan }, parsed.hdbscan),
  };
  return RunConfigSchema.parse(config);
}

function validateRunInputAgainstSnapshot(snapshot: NonNullable<ReturnType<typeof readSnapshot>>, config: RunConfig, views: readonly RunViewDraft[]): void {
  const count = snapshot.records.length;
  if (count < SNAPSHOT_MIN_RECORDS) {
    throw new ServiceError(
      'VALIDATION',
      `至少需要 ${SNAPSHOT_MIN_RECORDS} 条有效记录才能运行 UMAP/HDBSCAN（当前 ${count} 条）。`,
    );
  }
  if (config.hdbscan.minClusterSize > count) {
    throw new ServiceError(
      'VALIDATION',
      `min_cluster_size（${config.hdbscan.minClusterSize}）不能大于参与运行的记录数（${count}）。`,
    );
  }
  const availableFields = new Set(snapshot.fields.map((field) => field.path));
  for (const view of views) {
    for (const field of view.fields) {
      if (!availableFields.has(field)) {
        throw new ServiceError('VALIDATION', `视角「${view.name}」选择了不存在的字段：${field}`);
      }
    }
  }
  for (const view of views) {
    if (view.weight <= 0) continue;
    let usable = 0;
    for (const record of snapshot.records) {
      if (!buildViewText(record, view.fields, config.model.maxCharsPerView).missing) usable += 1;
    }
    if (usable === 0) {
      throw new ServiceError(
        'VALIDATION',
        `视角「${view.name}」在所选字段上没有可用文本（缺失 ${count}/${count}），不能作为聚类信号。请改选字段，或把该视角权重设为 0。若数据缺少文档形态字段，仅靠调整权重无法保证分开相关类别。`,
      );
    }
  }
}

function toServiceUnavailable(error: unknown): never {
  if (error instanceof MlClientError) {
    throw new ServiceError('UNAVAILABLE', formatMlError(error), {
      code: error.code,
      hint: error.hint,
    });
  }
  throw error;
}

export async function getMlHealthView() {
  const url = getMlBaseUrl();
  const checkedAt = nowIso();
  try {
    const health = await mlHealth();
    return { reachable: true, url, checkedAt, health, error: null };
  } catch (error) {
    return {
      reachable: false,
      url,
      checkedAt,
      health: null,
      error: formatMlError(error),
    };
  }
}

export async function createRun(input: CreateRunRequest): Promise<RunDetail> {
  const parsed = CreateRunRequestSchema.parse(input);
  const snapshot = readSnapshot(parsed.snapshotId);
  if (!snapshot) throw new ServiceError('NOT_FOUND', `快照不存在：${parsed.snapshotId}`);
  const views = normalizedViews(parsed.views);
  const config = buildConfig(snapshot.id, parsed, views);
  validateRunInputAgainstSnapshot(snapshot, config, parsed.views);

  let health: MlHealth;
  try {
    health = await mlHealth();
    validateHealthForConfig(health, config);
  } catch (error) {
    toServiceUnavailable(error);
  }
  const checkedHealth = health!;

  const id = newRunId();
  const createdAt = nowIso();
  const record: RunRecord = {
    schemaVersion: 1,
    id,
    createdAt,
    updatedAt: createdAt,
    revision: 1,
    snapshot: {
      id: snapshot.id,
      filename: snapshot.filename,
      recordCount: snapshot.records.length,
      contentDigest: snapshotContentDigest(snapshot),
    },
    config,
    status: 'queued',
    stages: newStages(),
    failedStage: null,
    error: null,
    warnings: [],
    stats: {
      recordCount: snapshot.records.length,
      combinedDimension: null,
      clusterCount: null,
      noiseCount: null,
      noiseRatio: null,
    },
    artifacts: {
      views: [],
      combined: null,
      reduction: null,
      clustering: null,
      visualization: null,
    },
    model: modelInfoFromHealth(checkedHealth, config),
    runtime: runtimeFromHealth(checkedHealth),
  };
  writeRun(record);
  kickRun(id);
  return getRunDetail(id);
}

export async function retryRun(id: string): Promise<RunDetail> {
  const stored = readRun(id);
  if (!stored) throw new ServiceError('NOT_FOUND', `运行不存在：${id}`);
  if (runnerState().active.has(id)) {
    throw new ServiceError('CONFLICT', '该运行正在执行或排队中，不能重复启动。');
  }
  const run = reconcileOrphanedRun(stored);
  if (run.status === 'completed') {
    throw new ServiceError('CONFLICT', '该运行已经完成，无需重试；如需调整参数请新建运行。');
  }
  if (run.status === 'queued' || run.status === 'running') {
    throw new ServiceError('CONFLICT', '该运行正在执行或排队中，不能重复启动。');
  }
  for (const stage of run.stages) {
    if (stage.status === 'completed') continue;
    stage.status = 'pending';
    stage.progress = 0;
    stage.detail = null;
    stage.error = null;
    stage.startedAt = null;
    stage.finishedAt = null;
    stage.durationMs = null;
    stage.cacheHit = false;
    stage.cacheKey = null;
  }
  run.status = 'queued';
  run.failedStage = null;
  run.error = null;
  persist(run);
  kickRun(id);
  return getRunDetail(id);
}

/** 测试辅助：等待运行进入终态（completed / failed / cancelled），超时抛错。 */
export async function waitForRunToFinish(
  id: string,
  options: { timeoutMs?: number; pollMs?: number } = {},
): Promise<RunDetail> {
  const timeoutMs = options.timeoutMs ?? 30_000;
  const pollMs = options.pollMs ?? 20;
  const started = Date.now();
  for (;;) {
    const run = getRunDetail(id);
    if (run.status === 'completed' || run.status === 'failed' || run.status === 'cancelled') {
      return run;
    }
    if (Date.now() - started > timeoutMs) {
      throw new Error(`等待运行 ${id} 结束超时（${timeoutMs} ms），当前状态：${run.status}`);
    }
    await new Promise((resolve) => setTimeout(resolve, pollMs));
  }
}

/** 仅用于 UI：当前是否有运行在队列或执行中。 */
export function isRunActive(id: string): boolean {
  return runnerState().active.has(id);
}

// 避免未使用导入告警；同时方便后续票直接复用阶段标签。
export const RUN_STAGE_LABEL = STAGE_LABELS;
