import { z } from 'zod';
import { SnapshotRecordFindingSchema } from './runs';

/** 共享契约：浏览器、Next 路由和服务层只通过这里描述的数据形状交互。 */

export * from './ml';
export * from './runs';
export * from './review';
export * from './predictors';
export * from './audit';
export * from './audit-labels';
export * from './exports';

export const JsonObjectSchema = z.record(z.string(), z.unknown());
export type JsonObject = z.infer<typeof JsonObjectSchema>;

export const SnapshotSourceKindSchema = z.enum(['upload', 'paste']);
export type SnapshotSourceKind = z.infer<typeof SnapshotSourceKindSchema>;

export const InvalidLineReasonSchema = z.enum(['empty', 'invalid_json', 'not_object']);
export type InvalidLineReason = z.infer<typeof InvalidLineReasonSchema>;

export const InvalidLineSchema = z.object({
  lineNumber: z.number().int().positive(),
  reason: InvalidLineReasonSchema,
  message: z.string(),
  raw: z.string(),
});
export type InvalidLine = z.infer<typeof InvalidLineSchema>;

export const DuplicateBusinessIdSchema = z.object({
  businessId: z.string(),
  lineNumbers: z.array(z.number().int().positive()),
});
export type DuplicateBusinessId = z.infer<typeof DuplicateBusinessIdSchema>;

export const SnapshotRecordSchema = z.object({
  /** 来源文件中的行号，从 1 开始；同一快照内它就是行身份。 */
  lineNumber: z.number().int().positive(),
  /** 该行原始 JSON 文本（不含换行符与 BOM）。 */
  rawJson: z.string(),
  data: JsonObjectSchema,
  businessId: z.string().nullable(),
});
export type SnapshotRecord = z.infer<typeof SnapshotRecordSchema>;

export const FieldProfileSchema = z.object({
  /** 点路径，例如 `content` 或 `meta.docType`。 */
  path: z.string(),
  /** 非空值的记录数。空字符串、仅空白、null 与缺失都不算填充。 */
  fillCount: z.number().int().nonnegative(),
  fillRate: z.number().min(0).max(1),
  example: z.string().nullable(),
});
export type FieldProfile = z.infer<typeof FieldProfileSchema>;

export const SnapshotStatsSchema = z.object({
  totalLines: z.number().int().nonnegative(),
  validRecords: z.number().int().nonnegative(),
  invalidLines: z.number().int().nonnegative(),
  emptyLines: z.number().int().nonnegative(),
  invalidJsonLines: z.number().int().nonnegative(),
  nonObjectLines: z.number().int().nonnegative(),
  duplicateBusinessIdGroups: z.number().int().nonnegative(),
  duplicateBusinessIdRecords: z.number().int().nonnegative(),
  emptyRecordCount: z.number().int().nonnegative().default(0),
  overlongRecordCount: z.number().int().nonnegative().default(0),
  flaggedRecordCount: z.number().int().nonnegative().default(0),
  fieldCount: z.number().int().nonnegative(),
});
export type SnapshotStats = z.infer<typeof SnapshotStatsSchema>;

export const ValidationReportSchema = z.object({
  invalidLines: z.array(InvalidLineSchema),
  duplicateBusinessIds: z.array(DuplicateBusinessIdSchema),
  /** empty-record / overlong-text 等有效行的记录级发现，由运行前选择是否纳入。 */
  recordFindings: z.array(SnapshotRecordFindingSchema).default([]),
});
export type ValidationReport = z.infer<typeof ValidationReportSchema>;

export const SnapshotSchema = z.object({
  schemaVersion: z.literal(1),
  id: z.string(),
  createdAt: z.string(),
  sourceKind: SnapshotSourceKindSchema,
  filename: z.string().nullable(),
  businessIdField: z.string().nullable(),
  stats: SnapshotStatsSchema,
  validation: ValidationReportSchema,
  fields: z.array(FieldProfileSchema),
  records: z.array(SnapshotRecordSchema),
});
export type Snapshot = z.infer<typeof SnapshotSchema>;

export const SnapshotSummarySchema = SnapshotSchema.pick({
  schemaVersion: true,
  id: true,
  createdAt: true,
  sourceKind: true,
  filename: true,
  businessIdField: true,
  stats: true,
});
export type SnapshotSummary = z.infer<typeof SnapshotSummarySchema>;

export const ImportSnapshotRequestSchema = z.object({
  text: z.string(),
  filename: z.string().trim().max(255, '文件名过长').nullish(),
  businessIdField: z.string().trim().max(200, '业务 ID 字段名过长').nullish(),
  sourceKind: SnapshotSourceKindSchema.optional(),
});
export type ImportSnapshotRequest = z.infer<typeof ImportSnapshotRequestSchema>;

export const SnapshotListResponseSchema = z.object({
  snapshots: z.array(SnapshotSummarySchema),
});
export type SnapshotListResponse = z.infer<typeof SnapshotListResponseSchema>;

export const SnapshotResponseSchema = z.object({
  snapshot: SnapshotSchema,
});
export type SnapshotResponse = z.infer<typeof SnapshotResponseSchema>;

/** 对外只暴露是否已配置和掩码；完整 API Key 永远不进入这个形状。 */
export const LlmSettingsViewSchema = z.object({
  baseUrl: z.string(),
  model: z.string(),
  configured: z.boolean(),
  apiKeyConfigured: z.boolean(),
  apiKeyMask: z.string().nullable(),
  updatedAt: z.string().nullable(),
});
export type LlmSettingsView = z.infer<typeof LlmSettingsViewSchema>;

export const LlmSettingsUpdateSchema = z
  .object({
    baseUrl: z
      .string()
      .trim()
      .min(1, '请填写 Base URL')
      .max(2048, 'Base URL 过长')
      .url('Base URL 需为合法地址')
      .refine((value) => /^https?:\/\//i.test(value), 'Base URL 需以 http:// 或 https:// 开头'),
    model: z.string().trim().min(1, '请填写模型名').max(200, '模型名过长'),
    /** 留空或省略表示沿用已保存的密钥。 */
    apiKey: z.string().trim().max(4096, 'API Key 过长').optional(),
    clearApiKey: z.boolean().optional(),
  })
  .superRefine((value, ctx) => {
    if (value.clearApiKey && value.apiKey) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['apiKey'],
        message: '不能同时设置并清除 API Key',
      });
    }
  });
export type LlmSettingsUpdate = z.infer<typeof LlmSettingsUpdateSchema>;

export const LlmSettingsResponseSchema = z.object({
  settings: LlmSettingsViewSchema,
});
export type LlmSettingsResponse = z.infer<typeof LlmSettingsResponseSchema>;

export const ApiErrorResponseSchema = z.object({
  error: z.string(),
  context: z.record(z.string(), z.unknown()).nullable().optional(),
});
export type ApiErrorResponse = z.infer<typeof ApiErrorResponseSchema>;
