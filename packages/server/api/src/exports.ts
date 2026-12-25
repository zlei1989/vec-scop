import { createHash } from 'node:crypto';
import {
  EXPORT_KIND,
  EXPORT_NAMESPACE,
  EXPORT_PREVIEW_LIMIT,
  EXPORT_SCHEMA_VERSION,
  ExportAnnotationsSchema,
  ExportSummaryResponseSchema,
  HdbscanAssignmentsArtifactSchema,
  type EffectiveLabelAssignment,
  type ExportAnnotations,
  type ExportLabelSource,
  type ExportLabelStatus,
  type ExportModel,
  type ExportPreviewRow,
  type ExportStatusCounts,
  type ExportSummary,
  type ExportSummaryResponse,
  type ExportSuggestion,
  type HdbscanAssignmentsArtifact,
  type ReviewState,
  type RunRecord,
  type Snapshot,
  type SnapshotRecord,
} from '@workbench/contracts';
import { readCacheArtifact, readReviewState, readRun, readSnapshot } from '@workbench/core';
import { ServiceError } from './errors';
import { getEffectiveLabels } from './review';

/**
 * 票 06：正式标注 JSONL 导出。
 *
 * 一行 = 一条来源快照记录：原顶层字段浅拷贝进新对象，不修改快照文件；
 * 保留命名空间 `__labeling` 里给出最终标签（或 null）、标签状态、簇/子组、
 * 来源行号、快照与运行版本。未标注 / 噪声 / 仅有草稿建议都不填默认标签。
 * 测试记录与纠错池属于独立文件，不会混入这里。
 */

const PREVIEW_TEXT_LIMIT = 120;

export interface RunExportResult {
  runId: string;
  snapshotId: string;
  filename: string;
  jsonl: string;
  summary: ExportSummary;
  preview: ExportPreviewRow[];
}

function nowIso(): string {
  return new Date().toISOString();
}

function requireClustering(run: RunRecord): HdbscanAssignmentsArtifact {
  if (run.status !== 'completed') {
    throw new ServiceError(
      'CONFLICT',
      `运行尚未完成（当前状态：${run.status}），完成全部阶段后才能导出标注。请等待运行完成或先重试失败阶段。`,
    );
  }
  if (!run.artifacts.clustering) {
    throw new ServiceError(
      'CONFLICT',
      '运行缺少 HDBSCAN 聚类制品（clustering），暂时不能导出标注。请先完成聚类阶段。',
    );
  }
  let artifact: HdbscanAssignmentsArtifact;
  try {
    artifact = HdbscanAssignmentsArtifactSchema.parse(
      readCacheArtifact(run.artifacts.clustering.cacheKey, 'hdbscan-assignments'),
    );
  } catch (error) {
    throw new ServiceError(
      'CONFLICT',
      `聚类制品无法读取，不能导出标注：${error instanceof Error ? error.message : String(error)}`,
    );
  }
  return artifact;
}

/** 若来源记录已经使用了保留命名空间，拒绝导出（不静默覆盖用户原字段）。 */
function assertNamespaceFree(snapshot: Snapshot): void {
  const collisions = snapshot.records
    .filter((record) => Object.prototype.hasOwnProperty.call(record.data, EXPORT_NAMESPACE))
    .map((record) => record.lineNumber);
  if (collisions.length > 0) {
    throw new ServiceError(
      'CONFLICT',
      `不能导出：来源记录第 ${collisions.join('、')} 行已经包含顶层字段「${EXPORT_NAMESPACE}」，` +
        '它会被导出用的标注命名空间占用。请先移除或重命名该来源字段后重新导入（不会修改任何原快照或原文件）。',
      { lineNumbers: collisions, namespace: EXPORT_NAMESPACE },
    );
  }
}

function activeSuggestionOf(
  state: ReviewState | null,
  runId: string,
  clusterId: number | null,
): ExportSuggestion | null {
  if (!state || clusterId === null || clusterId < 0) return null;
  const cluster = state.runs[runId]?.clusters[String(clusterId)];
  if (!cluster?.activeSuggestionId) return null;
  const attempt = cluster.attempts.find((item) => item.id === cluster.activeSuggestionId);
  if (!attempt || attempt.status !== 'succeeded' || !attempt.suggestion) return null;
  return {
    attemptId: attempt.id,
    labelName: attempt.suggestion.name,
    confidence: attempt.suggestion.confidence,
    possibleMixed: attempt.suggestion.possibleMixed,
  };
}

function modelOf(run: RunRecord): ExportModel | null {
  if (!run.model) return null;
  return {
    id: run.model.id,
    weightsSha256: run.model.weightsSha256,
    dimension: run.model.dimension,
    device: run.model.device,
    dtype: run.model.dtype,
  };
}

function labelStatusOf(
  assignment: EffectiveLabelAssignment,
  suggestion: ExportSuggestion | null,
  noise: boolean,
): ExportLabelStatus {
  if (assignment.labelId !== null) return 'confirmed';
  if (noise) return 'noise';
  // 显式未归类（labelId=null 的行级覆写）优先于「有草稿建议」：不能把明确空值说成仅建议。
  if (assignment.explicitlyUnclassified) return 'unlabeled';
  if (suggestion) return 'suggestion-only';
  return 'unlabeled';
}

function previewText(record: SnapshotRecord): string {
  const content = record.data.content;
  const base =
    typeof content === 'string' && content.trim().length > 0 ? content : record.rawJson;
  const collapsed = base.replace(/\s+/g, ' ').trim();
  if (collapsed.length === 0) return '（空文本）';
  return collapsed.length > PREVIEW_TEXT_LIMIT
    ? `${collapsed.slice(0, PREVIEW_TEXT_LIMIT - 1)}…`
    : collapsed;
}

function buildAnnotations(args: {
  run: RunRecord;
  snapshot: Snapshot;
  record: SnapshotRecord;
  assignment: EffectiveLabelAssignment | null;
  suggestion: ExportSuggestion | null;
  model: ExportModel | null;
}): ExportAnnotations {
  const { run, snapshot, record, assignment, suggestion, model } = args;
  if (!assignment) {
    // 当前产品运行包含快照的全部有效记录；这里只对未来可能的分批运行防御。
    return ExportAnnotationsSchema.parse({
      schemaVersion: EXPORT_SCHEMA_VERSION,
      kind: EXPORT_KIND,
      snapshotId: snapshot.id,
      snapshotFilename: snapshot.filename ?? null,
      snapshotContentDigest: run.snapshot.contentDigest,
      runId: run.id,
      runCreatedAt: run.createdAt,
      runUpdatedAt: run.updatedAt,
      runRevision: run.revision,
      runStatus: run.status,
      sourceLineNumber: record.lineNumber,
      businessId: record.businessId,
      inRun: false,
      clusterId: null,
      subgroupId: null,
      labelId: null,
      labelName: null,
      labelSource: 'none',
      labelStatus: 'unlabeled',
      overridden: false,
      explicitlyUnclassified: false,
      noise: false,
      suggestion: null,
      model,
    });
  }
  const noise = assignment.clusterId === -1;
  const labelSource: ExportLabelSource = assignment.source;
  const labelStatus = labelStatusOf(assignment, suggestion, noise);
  return ExportAnnotationsSchema.parse({
    schemaVersion: EXPORT_SCHEMA_VERSION,
    kind: EXPORT_KIND,
    snapshotId: snapshot.id,
    snapshotFilename: snapshot.filename ?? null,
    snapshotContentDigest: run.snapshot.contentDigest,
    runId: run.id,
    runCreatedAt: run.createdAt,
    runUpdatedAt: run.updatedAt,
    runRevision: run.revision,
    runStatus: run.status,
    sourceLineNumber: record.lineNumber,
    businessId: record.businessId,
    inRun: true,
    clusterId: assignment.clusterId,
    subgroupId: assignment.subgroupId,
    labelId: assignment.labelId,
    labelName: assignment.labelName,
    labelSource,
    labelStatus,
    overridden: assignment.overridden,
    explicitlyUnclassified: assignment.explicitlyUnclassified,
    noise,
    suggestion: labelStatus === 'suggestion-only' ? suggestion : null,
    model,
  });
}

/**
 * 生成一次运行的完整标注导出（JSONL 文本 + 摘要 + 前 20 行预览）。
 * 只读快照/运行/缓存制品并可能懒初始化当前运行的复核状态（与 GET review 一致）；不写快照或运行。
 */
export function buildRunExport(runId: string): RunExportResult {
  const run = readRun(runId);
  if (!run) throw new ServiceError('NOT_FOUND', `运行不存在：${runId}`);
  const snapshot = readSnapshot(run.snapshot.id);
  if (!snapshot) throw new ServiceError('NOT_FOUND', `数据快照不存在：${run.snapshot.id}`);

  const clustering = requireClustering(run);
  assertNamespaceFree(snapshot);

  const assignments = getEffectiveLabels(runId);
  const assignmentByLine = new Map(assignments.map((item) => [item.lineNumber, item]));
  const reviewState = readReviewState(snapshot.id);
  const model = modelOf(run);
  const exportedAt = nowIso();
  // 注意：导出行本身不带「导出时间」（保持逐字节可复现，SHA-256 才可与下载内容对应）；
  // 时间只写在 summary.exportedAt。版本信息来自不可变的运行记录。
  const runLineSet = new Set(clustering.lineNumbers);

  const lines: string[] = [];
  const preview: ExportPreviewRow[] = [];
  const statusCounts: ExportStatusCounts = {
    confirmed: 0,
    suggestionOnly: 0,
    unlabeled: 0,
    noise: 0,
  };
  const labelCounts = new Map<string, { labelId: string; labelName: string; count: number }>();

  for (const record of snapshot.records) {
    const assignment = assignmentByLine.get(record.lineNumber) ?? null;
    const suggestion = assignment
      ? activeSuggestionOf(reviewState, run.id, assignment.clusterId)
      : null;
    const annotations = buildAnnotations({
      run,
      snapshot,
      record,
      assignment,
      suggestion,
      model,
    });
    lines.push(JSON.stringify({ ...record.data, [EXPORT_NAMESPACE]: annotations }));

    switch (annotations.labelStatus) {
      case 'confirmed':
        statusCounts.confirmed += 1;
        break;
      case 'suggestion-only':
        statusCounts.suggestionOnly += 1;
        break;
      case 'noise':
        statusCounts.noise += 1;
        break;
      default:
        statusCounts.unlabeled += 1;
    }
    if (annotations.labelId && annotations.labelName) {
      const existing = labelCounts.get(annotations.labelId);
      if (existing) existing.count += 1;
      else {
        labelCounts.set(annotations.labelId, {
          labelId: annotations.labelId,
          labelName: annotations.labelName,
          count: 1,
        });
      }
    }
    if (preview.length < EXPORT_PREVIEW_LIMIT) {
      preview.push({
        lineNumber: record.lineNumber,
        clusterId: annotations.clusterId,
        subgroupId: annotations.subgroupId,
        labelId: annotations.labelId,
        labelName: annotations.labelName,
        labelStatus: annotations.labelStatus,
        labelSource: annotations.labelSource,
        text: previewText(record),
      });
    }
  }

  const jsonl = lines.length > 0 ? `${lines.join('\n')}\n` : '';
  const summary: ExportSummary = {
    schemaVersion: EXPORT_SCHEMA_VERSION,
    namespace: EXPORT_NAMESPACE,
    runId: run.id,
    snapshotId: snapshot.id,
    snapshotFilename: snapshot.filename ?? null,
    runRevision: run.revision,
    runStatus: run.status,
    exportedAt,
    recordCount: snapshot.records.length,
    inRunCount: snapshot.records.filter((record) => runLineSet.has(record.lineNumber)).length,
    statusCounts,
    labels: [...labelCounts.values()].sort(
      (left, right) => right.count - left.count || left.labelName.localeCompare(right.labelName),
    ),
    jsonlBytes: Buffer.byteLength(jsonl, 'utf8'),
    jsonlSha256: createHash('sha256').update(jsonl, 'utf8').digest('hex'),
    previewLimit: EXPORT_PREVIEW_LIMIT,
  };

  return {
    runId: run.id,
    snapshotId: snapshot.id,
    filename: `labels-${run.id}.jsonl`,
    jsonl,
    summary,
    preview,
  };
}

/** `GET /api/runs/[id]/export?summary=1`：摘要 + 预览（不返回完整 JSONL 文本）。 */
export function getRunExportSummary(runId: string): ExportSummaryResponse {
  const result = buildRunExport(runId);
  return ExportSummaryResponseSchema.parse({ summary: result.summary, preview: result.preview });
}
