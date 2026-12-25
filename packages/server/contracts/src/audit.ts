import { z } from 'zod';

/**
 * 票 06：跨对象审计日志。
 *
 * 复核/拆分/保护/抽样等人工动作早已记录在 `ReviewState.audit`（按快照保存）。
 * 这里新增的是「数据集之外」的事件：LLM 设置变更、发布预测版本、测试、人工判定、
 * 纠错池条目。它们按事件一个不可变 JSON 文件保存在 `data/audit-log/<aud_id>.json`。
 * `GET /api/audit` 会把两类事件合并成统一的 `AuditLogEntry` 视图（时间倒序）。
 *
 * 隐私：设置事件只记录 baseUrl/model 与「密钥是否更换」，绝不记录 API Key 明文。
 */

export const AUDIT_LOG_CATEGORIES = [
  'review',
  'settings',
  'publish',
  'test',
  'feedback',
  'correction',
] as const;
export const AuditLogCategorySchema = z.enum(AUDIT_LOG_CATEGORIES);
export type AuditLogCategory = z.infer<typeof AuditLogCategorySchema>;

/** 独立审计日志（非复核状态）里可以出现的事件类别。 */
export const SYSTEM_AUDIT_CATEGORIES = [
  'settings',
  'publish',
  'test',
  'feedback',
  'correction',
] as const;
export const SystemAuditCategorySchema = z.enum(SYSTEM_AUDIT_CATEGORIES);
export type SystemAuditCategory = z.infer<typeof SystemAuditCategorySchema>;

export const SYSTEM_AUDIT_ACTIONS = [
  'settings-updated',
  'predictor-published',
  'test-recorded',
  'test-feedback-recorded',
  'correction-created',
] as const;
export const SystemAuditActionSchema = z.enum(SYSTEM_AUDIT_ACTIONS);
export type SystemAuditAction = z.infer<typeof SystemAuditActionSchema>;

export const SYSTEM_AUDIT_SCHEMA_VERSION = 1 as const;

export const SystemAuditEventSchema = z.object({
  schemaVersion: z.literal(SYSTEM_AUDIT_SCHEMA_VERSION),
  id: z.string().regex(/^aud_[a-zA-Z0-9-]+$/),
  at: z.string(),
  category: SystemAuditCategorySchema,
  action: SystemAuditActionSchema,
  snapshotId: z.string().nullable(),
  runId: z.string().nullable(),
  predictorId: z.string().nullable(),
  testRecordId: z.string().nullable(),
  correctionId: z.string().nullable(),
  labelId: z.string().nullable(),
  /** 人类可读的对象（例如「预测版本 pred_…」）；摘要说明发生了什么。 */
  target: z.string().min(1),
  summary: z.string().min(1),
  note: z.string().nullable(),
  /** 已脱敏的结构化细节；不允许出现 API Key。 */
  detail: z.record(z.string(), z.unknown()).nullable(),
});
export type SystemAuditEvent = z.infer<typeof SystemAuditEventSchema>;

/** `GET /api/audit` 的统一事件形状：把 ReviewState.audit 与系统审计日志合并。 */
export const AuditLogEntrySchema = z.object({
  id: z.string(),
  at: z.string(),
  category: AuditLogCategorySchema,
  action: z.string().min(1),
  /** 展示用中文动作名（由服务层给出；未知动作回落到 action 本身）。 */
  actionLabel: z.string().min(1),
  snapshotId: z.string().nullable(),
  runId: z.string().nullable(),
  predictorId: z.string().nullable(),
  testRecordId: z.string().nullable(),
  correctionId: z.string().nullable(),
  labelId: z.string().nullable(),
  clusterId: z.number().int().nonnegative().nullable(),
  lineNumber: z.number().int().positive().nullable(),
  target: z.string().min(1),
  summary: z.string().min(1),
  note: z.string().nullable(),
  detail: z.record(z.string(), z.unknown()).nullable(),
});
export type AuditLogEntry = z.infer<typeof AuditLogEntrySchema>;

export const AuditLogResponseSchema = z.object({
  events: z.array(AuditLogEntrySchema),
  total: z.number().int().nonnegative(),
});
export type AuditLogResponse = z.infer<typeof AuditLogResponseSchema>;

export const AUDIT_LOG_DEFAULT_LIMIT = 500;
export const AUDIT_LOG_MAX_LIMIT = 2000;
