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
  RunPreflightReportSchema,
  RunPreflightRequestSchema,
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
  type RunPreflightFinding,
  type RunPreflightReport,
  type RunPreflightRequest,
  type RunRowTruncation,
  type RunRecord,
  type RunRuntime,
  type RunStage,
  type RunStageName,
  type RunTruncationReport,
  type Snapshot,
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
import { normalizeExcludedLineNumbers, participatingRecords } from './run-input';
import {
  STAGE_LABELS,
  loadTypedArtifact,
  modelInfoFromHealth,
  newStages,
  persistRun,
  runtimeFromHealth,
  validateHealthForConfig,
} from './run-stages';
import { finalizeCancelled, kickRun, reconcileOrphanedRun, runnerState } from './run-runner';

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

function buildPreflightReport(
  snapshot: Snapshot,
  views: readonly RunViewDraft[],
  maxCharsPerView: number,
  excludedLineNumbers: readonly number[],
): RunPreflightReport {
  const snapshotFindings = snapshot.validation.recordFindings ?? [];
  const flagged = new Set(snapshotFindings.map((finding) => finding.lineNumber));
  const included = snapshot.records.filter(
    (record) => !excludedLineNumbers.includes(record.lineNumber),
  );
  const availableFields = new Set(snapshot.fields.map((field) => field.path));
  const viewReports = views.map((view, index) => {
    for (const field of view.fields) {
      if (!availableFields.has(field)) {
        throw new ServiceError('VALIDATION', `视角「${view.name}」选择了不存在的字段：${field}`);
      }
    }
    const missingLinesByField = new Map(view.fields.map((field) => [field, [] as number[]]));
    const findings: RunPreflightFinding[] = [];
    let missingCount = 0;
    let emptyCount = 0;
    let truncatedCount = 0;
    for (const record of snapshot.records) {
      const findingStart = findings.length;
      const built = buildViewText(record, view.fields, maxCharsPerView);
      if (built.missingFields.length > 0) missingCount += 1;
      for (const field of built.missingFields) {
        missingLinesByField.get(field)?.push(record.lineNumber);
        findings.push({
          lineNumber: record.lineNumber,
          viewIndex: index,
          viewName: view.name,
          field,
          kind: 'missing-field',
          message: `行 ${record.lineNumber} 在视角「${view.name}」缺少字段「${field}」或值为空。`,
          rawLength: null,
          maxCharsPerView: null,
        });
      }
      if (built.missing) {
        emptyCount += 1;
        findings.push({
          lineNumber: record.lineNumber,
          viewIndex: index,
          viewName: view.name,
          field: null,
          kind: 'empty-view-text',
          message: `行 ${record.lineNumber} 按视角「${view.name}」的所选字段构造后为空文本，无法为这个视角嵌入。`,
          rawLength: built.rawLength,
          maxCharsPerView,
        });
      }
      if (built.truncated) {
        truncatedCount += 1;
        findings.push({
          lineNumber: record.lineNumber,
          viewIndex: index,
          viewName: view.name,
          field: null,
          kind: 'char-truncated',
          message: `行 ${record.lineNumber} 在视角「${view.name}」构造文本为 ${built.rawLength} 字符，超过 ${maxCharsPerView} 字符上限，将截断后送入嵌入。`,
          rawLength: built.rawLength,
          maxCharsPerView,
        });
      }
      if (view.weight > 0 && findings.length > findingStart) flagged.add(record.lineNumber);
    }
    return {
      index,
      name: view.name,
      fields: [...view.fields],
      weight: view.weight,
      active: view.weight > 0,
      recordCount: snapshot.records.length,
      missingCount,
      emptyCount,
      truncatedCount,
      missingByField: view.fields.map((field) => ({
        field,
        missingCount: missingLinesByField.get(field)?.length ?? 0,
        lineNumbers: missingLinesByField.get(field) ?? [],
      })),
      findings,
    };
  });
  return RunPreflightReportSchema.parse({
    snapshotId: snapshot.id,
    maxCharsPerView,
    recordCount: snapshot.records.length,
    includedLineNumbers: included.map((record) => record.lineNumber),
    excludedLineNumbers: [...excludedLineNumbers],
    snapshotFindings,
    views: viewReports,
    flaggedLineNumbers: [...flagged].filter((line) => snapshot.records.some((record) => record.lineNumber === line)).sort((left, right) => left - right),
  });
}

/** ---------- 读取、路径对账与详情组装 ---------- */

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

function buildTruncationReport(run: RunRecord): RunTruncationReport {
  const byLine = new Map<number, RunRowTruncation>();
  for (const view of run.config.views) {
    if (view.weight <= 0) continue;
    const entry = run.artifacts.views.find((candidate) => candidate.viewId === view.id);
    if (!entry || entry.skipped || !entry.cacheKey) continue;
    try {
      const artifact = loadTypedArtifact(
        entry.cacheKey,
        'view-embeddings',
        ViewEmbeddingsArtifactSchema,
        '视角嵌入',
      );
      artifact.lineNumbers.forEach((lineNumber, index) => {
        const charTruncated = artifact.charTruncated[index] === true;
        const tokenTruncated = artifact.tokenTruncated[index] === true;
        let row = byLine.get(lineNumber);
        if (!row) {
          row = { lineNumber, charTruncated: false, tokenTruncated: false, views: [] };
          byLine.set(lineNumber, row);
        }
        row.charTruncated = row.charTruncated || charTruncated;
        row.tokenTruncated = row.tokenTruncated || tokenTruncated;
        row.views.push({
          viewId: view.id,
          viewName: view.name,
          charTruncated,
          tokenTruncated,
        });
      });
    } catch {
      // 运行详情主体会报告制品读取失败；这里不让截断明细破坏整个详情。
    }
  }
  const rows = [...byLine.values()]
    .filter((row) => row.charTruncated || row.tokenTruncated)
    .sort((left, right) => left.lineNumber - right.lineNumber);
  return {
    evaluatedRowCount: run.stats.recordCount,
    truncatedRowCount: rows.length,
    rows,
  };
}

function buildRunDetail(run: RunRecord): RunDetail {
  const base: RunDetail = {
    ...run,
    points: [],
    clusters: [],
    noiseMembers: [],
    truncation: buildTruncationReport(run),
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

/** 运行前检查所选视角字段：缺字段、空文本、字符截断、记录级问题都在创建前可见。 */
export function preflightRun(input: RunPreflightRequest): RunPreflightReport {
  const parsed = RunPreflightRequestSchema.parse(input);
  const snapshot = readSnapshot(parsed.snapshotId);
  if (!snapshot) throw new ServiceError('NOT_FOUND', `快照不存在：${parsed.snapshotId}`);
  const maxChars = parsed.maxCharsPerView ?? RUN_DEFAULTS.model.maxCharsPerView;
  const excluded = normalizeExcludedLineNumbers(snapshot, parsed.excludedLineNumbers);
  return buildPreflightReport(snapshot, parsed.views, maxChars, excluded);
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
  membership: RunConfig['membership'],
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
    membership,
    seed: parsed.seed ?? RUN_DEFAULTS.seed,
    model,
    umap: mergeDefined({ ...RUN_DEFAULTS.umap }, parsed.umap),
    visualization: mergeDefined({ ...RUN_DEFAULTS.visualization }, parsed.visualization),
    hdbscan: mergeDefined({ ...RUN_DEFAULTS.hdbscan }, parsed.hdbscan),
  };
  return RunConfigSchema.parse(config);
}

function validateRunInputAgainstSnapshot(snapshot: NonNullable<ReturnType<typeof readSnapshot>>, config: RunConfig, views: readonly RunViewDraft[]): void {
  const records = participatingRecords(snapshot, config.membership);
  const count = records.length;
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
    for (const record of records) {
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
  const membership = {
    excludedLineNumbers: normalizeExcludedLineNumbers(
      snapshot,
      parsed.membership?.excludedLineNumbers,
    ),
  };
  const config = buildConfig(snapshot.id, parsed, views, membership);
  const preflight = buildPreflightReport(
    snapshot,
    parsed.views,
    config.model.maxCharsPerView,
    membership.excludedLineNumbers,
  );
  validateRunInputAgainstSnapshot(snapshot, config, parsed.views);
  if (parsed.membership === undefined && preflight.flaggedLineNumbers.length > 0) {
    throw new ServiceError(
      'VALIDATION',
      `运行前检查发现 ${preflight.flaggedLineNumbers.length} 条带校验标记的有效来源行（行 ${preflight.flaggedLineNumbers.join('、')}）。` +
        '请显式提交 membership.excludedLineNumbers：传 [] 表示全部包含，列出部分行号表示排除它们；系统不会静默丢弃或强制包含。',
      {
        flaggedLineNumbers: preflight.flaggedLineNumbers,
        findings: preflight.views.flatMap((view) => view.findings),
        snapshotFindings: preflight.snapshotFindings,
      },
    );
  }
  const records = participatingRecords(snapshot, config.membership);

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
    cancelRequestedAt: null,
    snapshot: {
      id: snapshot.id,
      filename: snapshot.filename,
      recordCount: records.length,
      contentDigest: snapshotContentDigest({ records }),
    },
    config,
    status: 'queued',
    stages: newStages(),
    failedStage: null,
    error: null,
    warnings: [],
    stats: {
      recordCount: records.length,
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
  run.cancelRequestedAt = null;
  persistRun(run, { preserveCancelRequest: false });
  kickRun(id);
  return getRunDetail(id);
}

/**
 * 请求取消运行。执行中的阶段不会被强行中止：记录 cancelRequestedAt，
 * 当前阶段结束后由 runner 在安全边界把 run/未完成阶段持久化为 cancelled。
 * 尚在排队的任务会立即取消并移出队列；无活跃任务的遗留状态也直接按 cancelled 落盘。
 */
export function cancelRun(id: string): RunDetail {
  const stored = readRun(id);
  if (!stored) throw new ServiceError('NOT_FOUND', `运行不存在：${id}`);
  if (stored.status === 'cancelled') return getRunDetail(id);
  if (stored.status === 'completed') {
    throw new ServiceError('CONFLICT', '该运行已经完成，无需取消；如需调整参数请新建运行。');
  }
  if (stored.status === 'failed') {
    throw new ServiceError('CONFLICT', '该运行已经失败，没有正在执行的任务可取消；可直接重试失败阶段。');
  }
  const state = runnerState();
  if (stored.status === 'queued') {
    const index = state.queue.findIndex((job) => job.id === id);
    if (index >= 0) {
      const [job] = state.queue.splice(index, 1);
      state.active.delete(id);
      state.cancelRequested.delete(id);
      job?.resolve();
      finalizeCancelled(stored);
      return getRunDetail(id);
    }
    if (!state.active.has(id)) {
      finalizeCancelled(stored);
      return getRunDetail(id);
    }
    // 极短竞态：任务可能刚被 runner 取走但磁盘还没写入 running，按执行中请求处理。
  }
  if (state.active.has(id)) {
    const at = nowIso();
    state.cancelRequested.add(id);
    stored.cancelRequestedAt = at;
    stored.updatedAt = at;
    stored.revision += 1;
    writeRun(stored);
    return getRunDetail(id);
  }
  // 进程重启后遗留的 queued/running 没有真实任务；既然用户明确取消，直接持久化为 cancelled。
  finalizeCancelled(stored);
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
