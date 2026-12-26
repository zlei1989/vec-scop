import { randomUUID } from 'node:crypto';
import {
  COMBINED_VECTOR_FORMULA,
  PREDICTION_STATUS_LABELS,
  PREDICTOR_CANDIDATE_LIMIT,
  PREDICTOR_CLASSIFIER_METHOD,
  PREDICTOR_EVIDENCE_LIMIT,
  PREDICTOR_SCHEMA_VERSION,
  PREDICTOR_KIND,
  RUN_TEXT_RULE,
  PredictorDetailSchema,
  PredictorVersionSchema,
  TestFeedbackSchema,
  TestRecordViewSchema,
  PredictRequestSchema,
  TEST_VERDICT_LABELS,
  type CombinedEmbeddingsArtifact,
  type CorrectionEntry,
  type PredictionInputView,
  type PredictorAnchorCheck,
  type PredictorDetail,
  type PredictorLabel,
  type PredictorPublishBlocker,
  type PredictorSummary,
  type PredictorTrainingSample,
  type PredictorVersion,
  type PublishBlocker,
  type PublishGate,
  type RunRecord,
  type SnapshotRecord,
  type TestFeedback,
  type TestHistoryFilter,
  type TestJudgement,
  type TestRecord,
  type TestRecordView,
  type PredictRequest,
} from '@vec-scope/contracts';
import {
  CombinedEmbeddingsArtifactSchema,
  PREDICTOR_DEFAULT_ACCEPT_THRESHOLD,
  PREDICTOR_DEFAULT_MIN_GAP,
} from '@vec-scope/contracts';
import {
  buildViewText,
  calibrateThresholds,
  checkAnchorPredictions,
  classifyVector,
  combineWeightedVectors,
  formatMlError,
  l2Norm,
  listCorrectionEntries,
  listPredictorVersions,
  listTestRecordIds,
  mlEmbed,
  mlHealth,
  readCacheArtifact,
  readCorrectionEntry,
  readPredictorVersion,
  readReviewState,
  readRun,
  readSnapshot,
  readTestJudgement,
  readTestRecord,
  writeCorrectionImmutable,
  writePredictorVersion,
  writeTestJudgementImmutable,
  writeTestRecordImmutable,
  type BuiltViewText,
} from '@vec-scope/core';
import { ServiceError } from './errors';
import { getEffectiveLabels, getPublishGate } from './review';
import { appendSystemAudit } from './audit';

/**
 * 票 05 服务端编排：
 * - publishPredictor：只把 getEffectiveLabels 中 labelId !== null 的人工确认行冻结成预测版本；
 *   先过 04 的 getPublishGate（无确认标签 / 保护对冲突），再追加分类器锚点留一预测检查；
 * - predictWithPredictor：只读已冻结版本 → 同一 buildViewText + 同一本地 /embed + 同一加权合并公式 →
 *   冻结的余弦最近邻分类器；不读可变复核状态、不调用 LLM、不使用 UMAP/HDBSCAN 坐标；
 * - 测试记录、人工判定、纠错池都是独立不可变文件，不修改预测版本或复核状态。
 */

const nowIso = (): string => new Date().toISOString();
const PREVIEW_LENGTH = 180;

/** ---------- 视图转换 ---------- */

function toPredictorDetail(version: PredictorVersion): PredictorDetail {
  const { trainingSamples: _trainingSamples, ...detail } = version;
  return PredictorDetailSchema.parse(detail);
}

function toPredictorSummary(version: PredictorVersion): PredictorSummary {
  return {
    id: version.id,
    createdAt: version.createdAt,
    runId: version.runId,
    snapshotId: version.snapshotId,
    snapshotFilename: version.snapshotFilename,
    labelCount: version.labelCount,
    trainingRowCount: version.trainingRowCount,
    provisional: version.thresholds.provisional,
    acceptThreshold: version.thresholds.acceptThreshold,
    minGap: version.thresholds.minGap,
    labelNames: version.taxonomy.map((label) => label.labelName),
  };
}

export function listPredictors(): PredictorSummary[] {
  return listPredictorVersions().map(toPredictorSummary);
}

function requirePredictorVersion(id: string): PredictorVersion {
  let version: PredictorVersion | null = null;
  try {
    version = readPredictorVersion(id);
  } catch (error) {
    throw new ServiceError(
      'INTERNAL',
      `预测版本 ${id} 的本地文件损坏，无法读取：${error instanceof Error ? error.message : String(error)}`,
    );
  }
  if (!version) throw new ServiceError('NOT_FOUND', `预测版本不存在：${id}`);
  return version;
}

export function getPredictor(id: string): PredictorDetail {
  return toPredictorDetail(requirePredictorVersion(id));
}

/** ---------- 发布（冻结） ---------- */

function gateBlocker(blocker: PublishBlocker): PredictorPublishBlocker {
  return {
    code: blocker.code === 'no-confirmed-labels' ? 'no-confirmed-labels' : 'protected-pair-conflict',
    message: blocker.message,
    pairId: blocker.pairId,
    conflictId: blocker.conflictId,
    anchorLineNumber: null,
    expectedLabelId: null,
    predictedLabelId: null,
    predictedLabelName: null,
    predictedStatus: null,
  };
}

function anchorBlocker(check: PredictorAnchorCheck): PredictorPublishBlocker {
  const statusText = PREDICTION_STATUS_LABELS[check.predictedStatus];
  let detail: string;
  if (check.predictedLabelId === null) {
    detail = `状态为「${statusText}」，没有任何候选标签`;
  } else if (check.predictedLabelId !== check.expectedLabelId) {
    const score = check.score !== null ? `，匹配分 ${check.score.toFixed(3)}` : '';
    const gap = check.gap !== null ? `，与第二名相差 ${check.gap.toFixed(3)}` : '';
    detail = `被预测为「${check.predictedLabelName ?? check.predictedLabelId}」（${statusText}${score}${gap}），不是其声明的标签「${check.expectedLabelName}」`;
  } else {
    detail = `top1 虽是「${check.expectedLabelName}」，但状态为「${statusText}」，没有足够把握自动定类`;
  }
  return {
    code: 'anchor-mispredicted',
    message: `保护对「${check.expectedLabelName}」的锚点（第 ${check.lineNumber} 行）用冻结分类器留一预测时${detail}。请补充该标签更多的已确认样本，或调整锚点、撤回该保护对后再发布。`,
    pairId: check.pairId,
    conflictId: null,
    anchorLineNumber: check.lineNumber,
    expectedLabelId: check.expectedLabelId,
    predictedLabelId: check.predictedLabelId,
    predictedLabelName: check.predictedLabelName,
    predictedStatus: check.predictedStatus,
  };
}

/** 与复核样本同源的「活跃视角文本」（去重、以空行连接），只用于冻结证据预览。 */
function buildSampleText(run: RunRecord, record: SnapshotRecord): string {
  const parts: string[] = [];
  for (const view of run.config.views) {
    if (view.weight <= 0) continue;
    const built: BuiltViewText = buildViewText(record, view.fields, run.config.model.maxCharsPerView);
    if (built.text.length > 0 && !parts.includes(built.text)) parts.push(built.text);
  }
  return parts.join('\n\n');
}

function previewOf(text: string): string {
  const collapsed = text.replace(/\s+/g, ' ').trim();
  if (collapsed.length === 0) return '（空文本）';
  return collapsed.length > PREVIEW_LENGTH ? `${collapsed.slice(0, PREVIEW_LENGTH - 1)}…` : collapsed;
}

function readCombinedArtifact(run: RunRecord): CombinedEmbeddingsArtifact {
  const ref = run.artifacts.combined;
  if (!ref) {
    throw new ServiceError(
      'CONFLICT',
      '运行还没有加权嵌入制品（combined-embeddings），无法发布预测版本；请等待运行完成或重试失败阶段。',
    );
  }
  try {
    const parsed = CombinedEmbeddingsArtifactSchema.safeParse(
      readCacheArtifact(ref.cacheKey, 'combined-embeddings'),
    );
    if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? '格式错误');
    return parsed.data;
  } catch (error) {
    throw new ServiceError(
      'CONFLICT',
      `无法读取本次运行的加权嵌入制品（${ref.cacheKey}）：${
        error instanceof Error ? error.message : String(error)
      }。请重新运行嵌入阶段后再发布。`,
    );
  }
}

/**
 * 从当前运行的「有效确认标签」发布不可变预测版本。
 * 训练行 = getEffectiveLabels(runId).filter(labelId !== null)：已接受簇标签、复核子组标签、
 * 人工行级覆写（override > subgroup > cluster）；显式未归类、未复核、噪声（除非被人工确认）不进入。
 */
export function publishPredictor(runId: string): PredictorDetail {
  const run = readRun(runId);
  if (!run) throw new ServiceError('NOT_FOUND', `运行不存在：${runId}`);

  // 04 共享门禁：无确认标签 / 保护对混簇、混子组、锚点失配、行覆写矛盾。
  const gate: PublishGate = getPublishGate(runId);
  if (!gate.allowed) {
    const blockers = gate.blockers.map(gateBlocker);
    throw new ServiceError(
      'CONFLICT',
      `当前运行还不能发布预测版本：${blockers.map((blocker) => blocker.message).join('；')}`,
      { blockers },
    );
  }

  const assignments = getEffectiveLabels(runId);
  const confirmed = assignments.filter((assignment) => assignment.labelId !== null);
  if (confirmed.length === 0) {
    // getPublishGate 已检查；这里仅防御。
    const blocker: PredictorPublishBlocker = {
      code: 'no-confirmed-labels',
      message: '还没有任何已确认标签，请先完成人工复核再发布预测版本。',
      pairId: null,
      conflictId: null,
      anchorLineNumber: null,
      expectedLabelId: null,
      predictedLabelId: null,
      predictedLabelName: null,
      predictedStatus: null,
    };
    throw new ServiceError('CONFLICT', `当前运行还不能发布预测版本：${blocker.message}`, {
      blockers: [blocker],
    });
  }

  const state = readReviewState(run.snapshot.id);
  if (!state) {
    throw new ServiceError('CONFLICT', '找不到该数据集当前的复核状态，请先在复核页完成复核后再发布。');
  }
  const labelById = new Map(state.labels.map((label) => [label.id, label]));
  const snapshot = readSnapshot(run.snapshot.id);
  if (!snapshot) throw new ServiceError('NOT_FOUND', `数据快照不存在：${run.snapshot.id}`);
  if (!run.model) {
    throw new ServiceError('CONFLICT', '运行缺少冻结的嵌入模型信息，无法发布预测版本；请等待运行完成或重试。');
  }
  const combined = readCombinedArtifact(run);
  const vectorByLine = new Map<number, number[]>();
  combined.lineNumbers.forEach((lineNumber, index) => {
    const vector = combined.vectors[index];
    if (vector) vectorByLine.set(lineNumber, vector);
  });
  const recordsByLine = new Map(snapshot.records.map((record) => [record.lineNumber, record]));

  const missingVectors: number[] = [];
  const missingLabels: number[] = [];
  const samples: PredictorTrainingSample[] = [];
  for (const assignment of confirmed) {
    const labelId = assignment.labelId as string;
    if (!labelById.has(labelId)) {
      missingLabels.push(assignment.lineNumber);
      continue;
    }
    const vector = vectorByLine.get(assignment.lineNumber);
    if (!vector) {
      missingVectors.push(assignment.lineNumber);
      continue;
    }
    if (vector.length !== combined.dimension) {
      missingVectors.push(assignment.lineNumber);
      continue;
    }
    const record = recordsByLine.get(assignment.lineNumber);
    const text = record ? buildSampleText(run, record) : '';
    samples.push({
      lineNumber: assignment.lineNumber,
      labelId,
      preview: previewOf(text),
      vector: [...vector],
    });
  }
  if (missingLabels.length > 0) {
    throw new ServiceError(
      'CONFLICT',
      `以下已确认行引用了不存在的标签，无法发布：第 ${missingLabels.join('、')} 行。请刷新复核状态后重试。`,
    );
  }
  if (missingVectors.length > 0) {
    throw new ServiceError(
      'CONFLICT',
      `以下已确认行缺少可用的加权嵌入向量：第 ${missingVectors.join('、')} 行。请等待运行完成或重试嵌入阶段后再发布预测版本。`,
    );
  }
  samples.sort((left, right) => left.lineNumber - right.lineNumber);

  const countByLabel = new Map<string, number>();
  for (const sample of samples) {
    countByLabel.set(sample.labelId, (countByLabel.get(sample.labelId) ?? 0) + 1);
  }
  const taxonomy: PredictorLabel[] = state.labels
    .filter((label) => (countByLabel.get(label.id) ?? 0) > 0)
    .map((label) => ({
      labelId: label.id,
      labelName: label.name,
      definition: label.definition,
      includeWhen: [...label.includeWhen],
      excludeWhen: [...label.excludeWhen],
      sampleCount: countByLabel.get(label.id) ?? 0,
    }));
  const classifierLabels = taxonomy.map((label) => ({
    labelId: label.labelId,
    labelName: label.labelName,
  }));

  const calibration = calibrateThresholds({ samples, labels: classifierLabels });
  const protectedPairs = gate.protection.pairs.map((pair) => ({
    pairId: pair.id,
    sides: [
      {
        labelId: pair.sides[0].labelId,
        labelName: pair.sides[0].labelName,
        anchors: [...pair.sides[0].anchors],
      },
      {
        labelId: pair.sides[1].labelId,
        labelName: pair.sides[1].labelName,
        anchors: [...pair.sides[1].anchors],
      },
    ] as [
      { labelId: string; labelName: string; anchors: number[] },
      { labelId: string; labelName: string; anchors: number[] },
    ],
  }));

  // 05 追加的锚点分类检查：对每个锚点做「排除锚点自身」的留一预测，必须 classified 且为声明标签。
  const anchorChecks = checkAnchorPredictions({
    samples,
    labels: classifierLabels,
    protectedPairs,
    acceptThreshold: calibration.thresholds.acceptThreshold,
    minGap: calibration.thresholds.minGap,
  });
  const failedAnchors = anchorChecks.filter((check) => !check.passed);
  if (failedAnchors.length > 0) {
    const blockers = failedAnchors.map(anchorBlocker);
    throw new ServiceError(
      'CONFLICT',
      `冻结分类器没有通过保护对锚点检查，不能发布：${blockers.map((blocker) => blocker.message).join('；')}`,
      { blockers },
    );
  }

  const createdAt = nowIso();
  const id = `pred_${randomUUID()}`;
  const detailCandidate = {
    schemaVersion: PREDICTOR_SCHEMA_VERSION,
    kind: PREDICTOR_KIND,
    id,
    createdAt,
    runId: run.id,
    snapshotId: run.snapshot.id,
    snapshotFilename: run.snapshot.filename ?? null,
    taxonomy,
    views: run.config.views,
    textRule: RUN_TEXT_RULE,
    vectorFormula: COMBINED_VECTOR_FORMULA,
    maxCharsPerView: run.config.model.maxCharsPerView,
    model: run.model,
    classifier: {
      method: PREDICTOR_CLASSIFIER_METHOD,
      version: 1 as const,
      candidateLimit: PREDICTOR_CANDIDATE_LIMIT,
      evidenceLimit: PREDICTOR_EVIDENCE_LIMIT,
      labelScore: 'max-cosine-similarity' as const,
    },
    thresholds: calibration.thresholds,
    validation: calibration.validation,
    protectedPairs,
    anchorChecks,
    source: {
      combinedCacheKey: combined.cacheKey,
      combinedDimension: combined.dimension,
      snapshotContentDigest: run.snapshot.contentDigest,
    },
    trainingRowCount: samples.length,
    labelCount: taxonomy.length,
    evidenceIndex: samples.map((sample) => ({
      lineNumber: sample.lineNumber,
      labelId: sample.labelId,
      preview: sample.preview,
    })),
  };
  const detail = PredictorDetailSchema.parse(detailCandidate);
  const version = PredictorVersionSchema.parse({ ...detail, trainingSamples: samples });
  try {
    writePredictorVersion(version);
  } catch (error) {
    throw new ServiceError(
      'INTERNAL',
      `写入预测版本失败：${error instanceof Error ? error.message : String(error)}`,
    );
  }
  appendSystemAudit({
    category: 'publish',
    action: 'predictor-published',
    snapshotId: detail.snapshotId,
    runId: detail.runId,
    predictorId: detail.id,
    target: `预测版本 ${detail.id}`,
    summary:
      `已发布预测版本 ${detail.id}：${detail.labelCount} 个标签 / ${detail.trainingRowCount} 条确认训练样本；` +
      `接受阈值 ${detail.thresholds.acceptThreshold}，最小间隔 ${detail.thresholds.minGap ?? '—'}` +
      `${detail.thresholds.provisional ? '（暂定，需人工确认）' : ''}；${detail.protectedPairs.length} 个保护对。`,
    detail: {
      runId: detail.runId,
      labelCount: detail.labelCount,
      trainingRowCount: detail.trainingRowCount,
      acceptThreshold: detail.thresholds.acceptThreshold,
      minGap: detail.thresholds.minGap,
      provisional: detail.thresholds.provisional,
      protectedPairCount: detail.protectedPairs.length,
      labels: detail.taxonomy.map((label) => ({
        labelId: label.labelId,
        labelName: label.labelName,
        sampleCount: label.sampleCount,
      })),
    },
  });
  return detail;
}

/** ---------- 在线预测 ---------- */

function mlFailure(prefix: string, caught: unknown): ServiceError {
  return new ServiceError('UNAVAILABLE', `${prefix}：${formatMlError(caught)}`);
}

function requiredInputFields(detail: Pick<PredictorDetail, 'views'>): string[] {
  const fields: string[] = [];
  const seen = new Set<string>();
  for (const view of detail.views) {
    if (view.weight <= 0) continue;
    for (const field of view.fields) {
      if (seen.has(field)) continue;
      seen.add(field);
      fields.push(field);
    }
  }
  return fields;
}

function buildInputNotice(
  detail: PredictorDetail,
  charTruncated: boolean,
  tokenTruncated: boolean,
): string | null {
  if (!charTruncated && !tokenTruncated) return null;
  const parts: string[] = [];
  if (charTruncated) {
    parts.push(
      `输入已按与训练相同的规则截断：每个视角最多保留 ${detail.maxCharsPerView} 字符（fields-newline-join-v1），预测仅基于截断后的文本。`,
    );
  }
  if (tokenTruncated) {
    parts.push(
      `输入超过本地模型 ${detail.model.maxSeqLength} token 上限，嵌入时按 token 截断，预测仅基于截断后的文本。`,
    );
  }
  return parts.join(' ');
}

/**
 * 用冻结版本预测自由输入并立即保存一条不可变测试记录。
 * 校验：缺字段/空字段 → VALIDATION，不产生任何预测记录；模型指纹不一致 → CONFLICT，不悄悄换模型。
 */
export async function predictWithPredictor(
  predictorId: string,
  input: PredictRequest,
): Promise<TestRecordView> {
  const version = requirePredictorVersion(predictorId);
  const parsedInput = PredictRequestSchema.parse(input);
  const detail = toPredictorDetail(version);

  const requiredFields = requiredInputFields(detail);
  const missing: string[] = [];
  for (const field of requiredFields) {
    const value = parsedInput.fields[field];
    if (value === undefined || value.trim().length === 0) missing.push(field);
  }
  if (missing.length > 0) {
    throw new ServiceError(
      'VALIDATION',
      `请填写必需字段：${missing.map((field) => `「${field}」`).join('、')}。这些字段来自预测版本 ${detail.id} 冻结的文本视角；不会用空值或其他模型补位。`,
    );
  }
  if (requiredFields.length === 0) {
    throw new ServiceError('CONFLICT', `预测版本 ${detail.id} 没有可用的活跃视角字段，无法预测。`);
  }

  const activeViews = detail.views.filter((view) => view.weight > 0);
  const builtViews = activeViews.map((view) => ({
    view,
    built: buildViewText({ data: parsedInput.fields }, view.fields, detail.maxCharsPerView),
  }));
  const emptyView = builtViews.find((item) => item.built.missing);
  if (emptyView) {
    throw new ServiceError(
      'VALIDATION',
      `视角「${emptyView.view.name}」按冻结字段构造后仍为空文本，请检查输入字段；不会用空向量补位。`,
    );
  }

  // 模型一致性：同一 Qwen 模型、同一权重指纹、同一维度；否则用可读错误阻止，不悄悄换模型。
  let health;
  try {
    health = await mlHealth();
  } catch (error) {
    throw mlFailure('无法连接本地嵌入服务', error);
  }
  if (!health.ok) {
    throw new ServiceError(
      'UNAVAILABLE',
      `本地嵌入模型当前不可用：${health.problems.join('；') || '健康检查未通过'}。请先修复本地模型环境。`,
    );
  }
  if (
    health.model.id !== detail.model.id ||
    health.model.weightsSha256 !== detail.model.weightsSha256 ||
    health.model.dimension !== detail.model.dimension
  ) {
    throw new ServiceError(
      'CONFLICT',
      `本地计算服务当前的嵌入模型（${health.model.id}，${health.model.dimension} 维，权重指纹 ${(health.model.weightsSha256 ?? '未知').slice(0, 12)}…）与预测版本 ${detail.id} 冻结的模型（${detail.model.id}，${detail.model.dimension} 维，权重指纹 ${detail.model.weightsSha256.slice(0, 12)}…）不一致；不会改用其他模型。请启动与发布时相同的本地模型。`,
    );
  }

  let response;
  try {
    response = await mlEmbed({
      texts: builtViews.map((item) => item.built.text),
      batchSize: detail.model.batchSize,
      device: detail.model.device,
      dtype: detail.model.dtype,
    });
  } catch (error) {
    throw mlFailure('本地嵌入失败', error);
  }
  if (
    response.count !== builtViews.length ||
    response.vectors.length !== builtViews.length ||
    response.tokenTruncated.length !== builtViews.length
  ) {
    throw new ServiceError(
      'UNAVAILABLE',
      `本地计算服务返回的嵌入数量不一致（需要 ${builtViews.length} 条，返回 ${response.vectors.length} 条）。`,
    );
  }
  if (response.dimension !== detail.model.dimension) {
    throw new ServiceError(
      'UNAVAILABLE',
      `本地计算服务返回的嵌入维度 ${response.dimension} 与预测版本冻结的维度 ${detail.model.dimension} 不一致。`,
    );
  }
  for (const vector of response.vectors) {
    if (vector.length !== detail.model.dimension) {
      throw new ServiceError('UNAVAILABLE', '本地计算服务返回了维度不一致的嵌入向量。');
    }
    const norm = l2Norm(vector);
    if (!Number.isFinite(norm) || Math.abs(norm - 1) > 1e-3) {
      throw new ServiceError('UNAVAILABLE', '本地计算服务返回的嵌入向量没有经过 L2 归一化，已拒绝用于预测。');
    }
  }

  let combinedVector: number[];
  try {
    const combined = combineWeightedVectors(
      builtViews.map((item, index) => ({
        vectors: [response.vectors[index]!],
        weight: item.view.weight,
      })),
    );
    combinedVector = combined.vectors[0]!;
  } catch (error) {
    throw new ServiceError(
      'VALIDATION',
      `无法按冻结权重合并输入嵌入：${error instanceof Error ? error.message : String(error)}`,
    );
  }

  const labels = detail.taxonomy.map((label) => ({
    labelId: label.labelId,
    labelName: label.labelName,
  }));
  const classification = classifyVector({
    queryVector: combinedVector,
    samples: version.trainingSamples,
    labels,
    acceptThreshold: detail.thresholds.acceptThreshold,
    minGap: detail.thresholds.minGap,
    protectedPairs: detail.protectedPairs,
  });

  const charTruncated = builtViews.some((item) => item.built.truncated);
  const tokenTruncated = response.tokenTruncated.some(Boolean);
  const inputViews: PredictionInputView[] = builtViews.map((item) => ({
    viewId: item.view.id,
    viewName: item.view.name,
    weight: item.view.weight,
    text: item.built.text,
    rawLength: item.built.rawLength,
    truncated: item.built.truncated,
    missingFields: item.built.missingFields,
  }));

  const createdAt = nowIso();
  const record: TestRecord = {
    schemaVersion: 1,
    kind: 'test-record',
    id: `tr_${randomUUID()}`,
    createdAt,
    predictorId: detail.id,
    predictorCreatedAt: detail.createdAt,
    runId: detail.runId,
    snapshotId: detail.snapshotId,
    labelOptions: labels,
    input: {
      fields: parsedInput.fields,
      views: inputViews,
      charTruncated,
      tokenTruncated,
      truncated: charTruncated || tokenTruncated,
    },
    prediction: {
      status: classification.status,
      candidates: classification.candidates,
      gap: classification.gap,
      acceptThreshold: detail.thresholds.acceptThreshold,
      minGap: detail.thresholds.minGap,
      provisional: detail.thresholds.provisional,
      protectedPairWarning: classification.protectedPairWarning,
      evidence: classification.evidence,
      notice: buildInputNotice(detail, charTruncated, tokenTruncated),
    },
  };
  try {
    writeTestRecordImmutable(record);
  } catch (error) {
    throw new ServiceError(
      'INTERNAL',
      `保存测试记录失败：${error instanceof Error ? error.message : String(error)}`,
    );
  }
  const top = record.prediction.candidates[0] ?? null;
  appendSystemAudit({
    category: 'test',
    action: 'test-recorded',
    snapshotId: detail.snapshotId,
    runId: detail.runId,
    predictorId: detail.id,
    testRecordId: record.id,
    labelId: top?.labelId ?? null,
    target: `测试记录 ${record.id}`,
    summary:
      `测试输入判定为「${PREDICTION_STATUS_LABELS[record.prediction.status]}」` +
      `${top ? `，主标签「${top.labelName}」匹配分 ${top.score}` : ''}` +
      `（预测版本 ${detail.id}）。`,
    detail: {
      status: record.prediction.status,
      topLabelId: top?.labelId ?? null,
      topLabelName: top?.labelName ?? null,
      topScore: top?.score ?? null,
      gap: record.prediction.gap,
      candidateCount: record.prediction.candidates.length,
    },
  });
  return { ...record, judgement: null };
}

/** ---------- 人工判定与纠错池 ---------- */

function readRecordView(record: TestRecord): TestRecordView {
  return TestRecordViewSchema.parse({ ...record, judgement: readTestJudgement(record.id) });
}

export function getTestRecord(id: string): TestRecordView {
  let record: TestRecord | null = null;
  try {
    record = readTestRecord(id);
  } catch (error) {
    throw new ServiceError(
      'INTERNAL',
      `测试记录 ${id} 的本地文件损坏，无法读取：${error instanceof Error ? error.message : String(error)}`,
    );
  }
  if (!record) throw new ServiceError('NOT_FOUND', `测试记录不存在：${id}`);
  return readRecordView(record);
}

function matchesHistoryFilter(record: TestRecordView, filter: TestHistoryFilter): boolean {
  switch (filter) {
    case 'all':
      return true;
    case 'incorrect':
      return (
        record.judgement?.verdict === 'wrong-label' || record.judgement?.verdict === 'new-category'
      );
    case 'uncertain':
      return (
        record.judgement?.verdict === 'uncertain' ||
        record.prediction.status === 'ambiguous' ||
        record.prediction.status === 'unknown'
      );
    case 'unjudged':
      return record.judgement === null;
  }
}

/** 测试历史：默认按时间倒序；可按人工判错 / 不确定 / 待判定与预测版本筛选。 */
export function listTestRecords(
  options: { filter?: TestHistoryFilter; predictorId?: string } = {},
): TestRecordView[] {
  const filter = options.filter ?? 'all';
  const records: TestRecordView[] = [];
  for (const id of listTestRecordIds()) {
    try {
      const record = readTestRecord(id);
      if (!record) continue;
      if (options.predictorId && record.predictorId !== options.predictorId) continue;
      const view = readRecordView(record);
      if (matchesHistoryFilter(view, filter)) records.push(view);
    } catch {
      /* 无法解析的记录不阻断历史列表 */
    }
  }
  records.sort(
    (left, right) =>
      right.createdAt.localeCompare(left.createdAt) || right.id.localeCompare(left.id),
  );
  return records;
}

export function listCorrections(): CorrectionEntry[] {
  return listCorrectionEntries();
}

export function getCorrection(id: string): CorrectionEntry | null {
  return readCorrectionEntry(id);
}

export interface RecordTestFeedbackResult {
  record: TestRecordView;
  correction: CorrectionEntry | null;
}

/**
 * 记录一条不可变人工判定（每条测试记录至多一次），wrong-label / new-category 另写入独立纠错池。
 * 不修改预测版本、不加入训练集、不改变复核状态；需要采纳纠错时必须重新发布新版本。
 */
export function recordTestFeedback(testRecordId: string, input: TestFeedback): RecordTestFeedbackResult {
  const record = readTestRecord(testRecordId);
  if (!record) throw new ServiceError('NOT_FOUND', `测试记录不存在：${testRecordId}`);
  if (readTestJudgement(testRecordId)) {
    throw new ServiceError(
      'CONFLICT',
      '该测试记录已经保存人工判定，不可改写；如需重新判断请再次预测生成新的测试记录。',
    );
  }
  const feedback = TestFeedbackSchema.parse(input);
  let correctedLabelId: string | null = null;
  let correctedLabelName: string | null = null;
  if (feedback.correctedLabelId !== undefined) {
    const match = record.labelOptions.find((label) => label.labelId === feedback.correctedLabelId);
    if (!match) {
      throw new ServiceError(
        'VALIDATION',
        `标签 ${feedback.correctedLabelId} 不在该测试记录所用预测版本 ${record.predictorId} 的标签体系中，请选择该版本的已有标签或填写新标签名。`,
      );
    }
    correctedLabelId = match.labelId;
    correctedLabelName = match.labelName;
  }
  const judgement: TestJudgement = {
    schemaVersion: 1,
    kind: 'test-judgement',
    id: `jdg_${randomUUID()}`,
    createdAt: nowIso(),
    testRecordId,
    verdict: feedback.verdict,
    correctedLabelId,
    correctedLabelName,
    newLabelName: feedback.newLabelName ?? null,
    note: feedback.note ?? null,
  };
  try {
    writeTestJudgementImmutable(judgement);
  } catch (error) {
    if (readTestJudgement(testRecordId)) {
      throw new ServiceError('CONFLICT', '该测试记录已经保存人工判定，不可改写。');
    }
    throw new ServiceError(
      'INTERNAL',
      `保存人工判定失败：${error instanceof Error ? error.message : String(error)}`,
    );
  }

  let correction: CorrectionEntry | null = null;
  if (feedback.verdict === 'wrong-label' || feedback.verdict === 'new-category') {
    const top = record.prediction.candidates[0] ?? null;
    correction = {
      schemaVersion: 1,
      kind: 'correction',
      id: `cor_${randomUUID()}`,
      createdAt: judgement.createdAt,
      testRecordId,
      judgementId: judgement.id,
      predictorId: record.predictorId,
      predictorCreatedAt: record.predictorCreatedAt,
      verdict: feedback.verdict,
      inputFields: record.input.fields,
      predictedStatus: record.prediction.status,
      predictedLabelId: top?.labelId ?? null,
      predictedLabelName: top?.labelName ?? null,
      correctedLabelId,
      correctedLabelName,
      newLabelName: judgement.newLabelName,
      note: judgement.note,
      status: 'pending',
    };
    try {
      writeCorrectionImmutable(correction);
    } catch (error) {
      throw new ServiceError(
        'INTERNAL',
        `保存纠错条目失败：${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  const correctionTarget =
    correction?.correctedLabelName ?? correction?.newLabelName ?? judgement.newLabelName;
  appendSystemAudit({
    category: 'feedback',
    action: 'test-feedback-recorded',
    snapshotId: record.snapshotId,
    runId: record.runId,
    predictorId: record.predictorId,
    testRecordId,
    correctionId: correction?.id ?? null,
    labelId: correctedLabelId,
    target: `测试记录 ${testRecordId}`,
    summary:
      `人工判定「${TEST_VERDICT_LABELS[feedback.verdict]}」` +
      `${correctionTarget ? ` → 「${correctionTarget}」` : ''}` +
      `（预测版本 ${record.predictorId}）。`,
    note: judgement.note,
    detail: {
      verdict: feedback.verdict,
      correctedLabelId,
      correctedLabelName,
      newLabelName: judgement.newLabelName,
      correctionId: correction?.id ?? null,
      predictedStatus: record.prediction.status,
      predictedLabelId: record.prediction.candidates[0]?.labelId ?? null,
      predictedLabelName: record.prediction.candidates[0]?.labelName ?? null,
    },
  });
  if (correction) {
    appendSystemAudit({
      category: 'correction',
      action: 'correction-created',
      snapshotId: record.snapshotId,
      runId: record.runId,
      predictorId: record.predictorId,
      testRecordId,
      correctionId: correction.id,
      labelId: correctedLabelId,
      target: `纠错条目 ${correction.id}`,
      summary:
        `纠错已进入待复核池（pending）：预测主标签「${correction.predictedLabelName ?? '—'}」` +
        ` → 人工纠正 ${correctionTarget ?? '（未指定）'}。不会自动加入训练或改变当前预测版本。`,
      note: judgement.note,
      detail: {
        verdict: correction.verdict,
        predictedLabelId: correction.predictedLabelId,
        predictedLabelName: correction.predictedLabelName,
        correctedLabelId: correction.correctedLabelId,
        correctedLabelName: correction.correctedLabelName,
        newLabelName: correction.newLabelName,
        judgementId: judgement.id,
      },
    });
  }
  return { record: { ...record, judgement }, correction };
}

/** 仅供测试/诊断：默认阈值常量（也用于说明 provisional 的来源）。 */
export const PREDICTOR_FALLBACK_THRESHOLDS = {
  acceptThreshold: PREDICTOR_DEFAULT_ACCEPT_THRESHOLD,
  minGap: PREDICTOR_DEFAULT_MIN_GAP,
} as const;
