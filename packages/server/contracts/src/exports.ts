import { z } from 'zod';
import { SuggestionConfidenceSchema } from './review';
import { RunStatusSchema } from './runs';

/**
 * 票 06：正式标注导出的共享契约。
 *
 * 导出是一份 JSONL：每行 = 一条来源快照记录，原有顶层字段原样保留（浅拷贝，
 * 不修改快照文件），并附加一个保留命名空间的 `__labeling` 对象（见 EXPORT_NAMESPACE）。
 * 来源行号、最终标签（或 null）、标签状态、簇/子组、快照与运行版本都在标注命名空间内。
 *
 * 若来源记录本来就有一个顶层 `__labeling` 字段，导出会拒绝并说明行号——
 * 不静默覆盖原字段，也不偷偷改命名空间。
 */

export const EXPORT_NAMESPACE = '__labeling' as const;
export const EXPORT_SCHEMA_VERSION = 1 as const;
export const EXPORT_KIND = 'labeling-annotations' as const;
export const EXPORT_PREVIEW_LIMIT = 20;

export const EXPORT_LABEL_STATUSES = [
  'confirmed',
  'suggestion-only',
  'unlabeled',
  'noise',
] as const;
export const ExportLabelStatusSchema = z.enum(EXPORT_LABEL_STATUSES);
export type ExportLabelStatus = z.infer<typeof ExportLabelStatusSchema>;

export const EXPORT_LABEL_STATUS_LABELS: Record<ExportLabelStatus, string> = {
  confirmed: '人工确认',
  'suggestion-only': '仅建议',
  unlabeled: '未标注',
  noise: '噪声',
};

export const EXPORT_LABEL_SOURCES = ['override', 'subgroup', 'cluster', 'none'] as const;
export const ExportLabelSourceSchema = z.enum(EXPORT_LABEL_SOURCES);
export type ExportLabelSource = z.infer<typeof ExportLabelSourceSchema>;

/** 仍是草稿（未接受）的 LLM 建议摘要；只是建议，不是最终标签。 */
export const ExportSuggestionSchema = z.object({
  attemptId: z.string(),
  labelName: z.string(),
  confidence: SuggestionConfidenceSchema,
  possibleMixed: z.boolean(),
});
export type ExportSuggestion = z.infer<typeof ExportSuggestionSchema>;

export const ExportModelSchema = z.object({
  id: z.string(),
  weightsSha256: z.string(),
  dimension: z.number().int().positive(),
  device: z.string(),
  dtype: z.string(),
});
export type ExportModel = z.infer<typeof ExportModelSchema>;

export const ExportAnnotationsSchema = z.object({
  schemaVersion: z.literal(EXPORT_SCHEMA_VERSION),
  kind: z.literal(EXPORT_KIND),
  snapshotId: z.string(),
  snapshotFilename: z.string().nullable(),
  snapshotContentDigest: z.string(),
  runId: z.string(),
  runCreatedAt: z.string(),
  runUpdatedAt: z.string(),
  runRevision: z.number().int().nonnegative(),
  runStatus: RunStatusSchema,
  /** 来源文件中从 1 开始的行号；与快照行身份一致。 */
  sourceLineNumber: z.number().int().positive(),
  businessId: z.string().nullable(),
  /** 该有效记录是否参与本次运行；被 membership.excludedLineNumbers 明确排除时为 false。 */
  inRun: z.boolean(),
  /** -1 表示 HDBSCAN 噪声；未参与运行为 null。 */
  clusterId: z.number().int().min(-1).nullable(),
  subgroupId: z.string().nullable(),
  labelId: z.string().nullable(),
  labelName: z.string().nullable(),
  /** override > subgroup > cluster > none；未确认时 none。 */
  labelSource: ExportLabelSourceSchema,
  labelStatus: ExportLabelStatusSchema,
  overridden: z.boolean(),
  explicitlyUnclassified: z.boolean(),
  noise: z.boolean(),
  suggestion: ExportSuggestionSchema.nullable(),
  model: ExportModelSchema.nullable(),
});
export type ExportAnnotations = z.infer<typeof ExportAnnotationsSchema>;

export const ExportStatusCountsSchema = z.object({
  confirmed: z.number().int().nonnegative(),
  suggestionOnly: z.number().int().nonnegative(),
  unlabeled: z.number().int().nonnegative(),
  noise: z.number().int().nonnegative(),
});
export type ExportStatusCounts = z.infer<typeof ExportStatusCountsSchema>;

export const ExportLabelCountSchema = z.object({
  labelId: z.string(),
  labelName: z.string(),
  count: z.number().int().positive(),
});
export type ExportLabelCount = z.infer<typeof ExportLabelCountSchema>;

export const ExportSummarySchema = z.object({
  schemaVersion: z.literal(EXPORT_SCHEMA_VERSION),
  namespace: z.literal(EXPORT_NAMESPACE),
  runId: z.string(),
  snapshotId: z.string(),
  snapshotFilename: z.string().nullable(),
  runRevision: z.number().int().nonnegative(),
  runStatus: RunStatusSchema,
  exportedAt: z.string(),
  recordCount: z.number().int().nonnegative(),
  inRunCount: z.number().int().nonnegative(),
  statusCounts: ExportStatusCountsSchema,
  labels: z.array(ExportLabelCountSchema),
  jsonlBytes: z.number().int().nonnegative(),
  jsonlSha256: z.string().regex(/^[a-f0-9]{64}$/),
  previewLimit: z.number().int().positive(),
});
export type ExportSummary = z.infer<typeof ExportSummarySchema>;

export const ExportPreviewRowSchema = z.object({
  lineNumber: z.number().int().positive(),
  clusterId: z.number().int().min(-1).nullable(),
  subgroupId: z.string().nullable(),
  labelId: z.string().nullable(),
  labelName: z.string().nullable(),
  labelStatus: ExportLabelStatusSchema,
  labelSource: ExportLabelSourceSchema,
  text: z.string(),
});
export type ExportPreviewRow = z.infer<typeof ExportPreviewRowSchema>;

export const ExportSummaryResponseSchema = z.object({
  summary: ExportSummarySchema,
  preview: z.array(ExportPreviewRowSchema),
});
export type ExportSummaryResponse = z.infer<typeof ExportSummaryResponseSchema>;
