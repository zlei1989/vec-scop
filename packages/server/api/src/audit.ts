import { randomUUID } from 'node:crypto';
import {
  AUDIT_LOG_DEFAULT_LIMIT,
  AUDIT_LOG_MAX_LIMIT,
  AuditLogResponseSchema,
  SYSTEM_AUDIT_SCHEMA_VERSION,
  SystemAuditEventSchema,
  type AuditLogCategory,
  type AuditLogEntry,
  type AuditLogResponse,
  type AuditEvent,
  type SystemAuditAction,
  type SystemAuditCategory,
  type SystemAuditEvent,
} from '@workbench/contracts';
import { listReviewStates, listSystemAuditEvents, writeSystemAuditEvent } from '@workbench/core';

/**
 * 票 06：统一审计视图 + 系统审计事件的写入入口。
 *
 * 复核类事件本来就在 ReviewState.audit（按快照、随复核动作写入）；这里负责
 * 「设置变更 / 发布 / 测试 / 人工判定 / 纠错」五类跨对象事件，并在读取时合并。
 * 所有 detail 都由调用方显式给出，API Key 永远不会进入审计。
 */

/** 复核审计动作的中文展示名（与复核页的徽标文案保持一致）。 */
export const REVIEW_AUDIT_ACTION_LABELS: Record<string, string> = {
  'samples-generated': '生成样本',
  'samples-regenerated': '重新生成样本',
  'sample-replaced': '调整样本',
  'suggestion-requested': '请求建议',
  'suggestion-succeeded': '建议成功',
  'suggestion-failed': '建议失败',
  'suggestion-rejected': '拒绝建议',
  'label-created': '创建标签',
  'label-updated': '更新标签',
  'cluster-label-accepted': '接受簇标签',
  'row-override-set': '设置行覆写',
  'row-override-cleared': '清除行覆写',
  'split-applied': '应用种子拆分',
  'protected-pair-created': '建立保护对',
  'protected-pair-updated': '更换保护对锚点',
  'protected-pair-removed': '撤回保护对',
  'subgroups-carried': '继承复核子组',
};

export const SYSTEM_AUDIT_ACTION_LABELS: Record<SystemAuditAction, string> = {
  'settings-updated': '更新 LLM 设置',
  'predictor-published': '发布预测版本',
  'test-recorded': '记录一次测试',
  'test-feedback-recorded': '记录人工判定',
  'correction-created': '进入纠错池',
};

export interface AppendSystemAuditInput {
  category: SystemAuditCategory;
  action: SystemAuditAction;
  snapshotId?: string | null;
  runId?: string | null;
  predictorId?: string | null;
  testRecordId?: string | null;
  correctionId?: string | null;
  labelId?: string | null;
  target: string;
  summary: string;
  note?: string | null;
  detail?: Record<string, unknown> | null;
  at?: string;
}

/** 写一条不可变系统审计事件；返回写入的事件（含生成的 ID 与时间）。 */
export function appendSystemAudit(input: AppendSystemAuditInput): SystemAuditEvent {
  const event = SystemAuditEventSchema.parse({
    schemaVersion: SYSTEM_AUDIT_SCHEMA_VERSION,
    id: `aud_${randomUUID()}`,
    at: input.at ?? new Date().toISOString(),
    category: input.category,
    action: input.action,
    snapshotId: input.snapshotId ?? null,
    runId: input.runId ?? null,
    predictorId: input.predictorId ?? null,
    testRecordId: input.testRecordId ?? null,
    correctionId: input.correctionId ?? null,
    labelId: input.labelId ?? null,
    target: input.target,
    summary: input.summary,
    note: input.note ?? null,
    detail: input.detail ?? null,
  });
  writeSystemAuditEvent(event);
  return event;
}

function reviewEventTarget(event: AuditEvent): string {
  const parts: string[] = [];
  if (event.runId) parts.push(`运行 ${event.runId}`);
  if (event.clusterId !== null) parts.push(`簇 ${event.clusterId}`);
  if (event.lineNumber !== null) parts.push(`行 ${event.lineNumber}`);
  if (event.labelId) parts.push(`标签 ${event.labelId}`);
  return parts.length > 0 ? parts.join(' · ') : `数据集 ${event.snapshotId}`;
}

function reviewEntry(event: AuditEvent): AuditLogEntry {
  return {
    id: event.id,
    at: event.at,
    category: 'review',
    action: event.action,
    actionLabel: REVIEW_AUDIT_ACTION_LABELS[event.action] ?? event.action,
    snapshotId: event.snapshotId,
    runId: event.runId,
    predictorId: null,
    testRecordId: null,
    correctionId: null,
    labelId: event.labelId,
    clusterId: event.clusterId,
    lineNumber: event.lineNumber,
    target: reviewEventTarget(event),
    summary: event.summary,
    note: event.note,
    detail: null,
  };
}

function systemEntry(event: SystemAuditEvent): AuditLogEntry {
  return {
    id: event.id,
    at: event.at,
    category: event.category,
    action: event.action,
    actionLabel: SYSTEM_AUDIT_ACTION_LABELS[event.action] ?? event.action,
    snapshotId: event.snapshotId,
    runId: event.runId,
    predictorId: event.predictorId,
    testRecordId: event.testRecordId,
    correctionId: event.correctionId,
    labelId: event.labelId,
    clusterId: null,
    lineNumber: null,
    target: event.target,
    summary: event.summary,
    note: event.note,
    detail: event.detail,
  };
}

export interface AuditLogQuery {
  snapshotId?: string;
  runId?: string;
  category?: AuditLogCategory;
  limit?: number;
}

/**
 * 统一审计：合并 ReviewState.audit（标签复核 / 拆分 / 锚点与保护）与系统审计
 * （设置 / 发布 / 测试 / 判定 / 纠错），时间倒序（同一毫秒按 id 倒序）。
 * `total` 是过滤后、截断前的总数；`limit` 被夹在 1..AUDIT_LOG_MAX_LIMIT。
 */
export function getAuditLog(query: AuditLogQuery = {}): AuditLogResponse {
  const entries: AuditLogEntry[] = [];
  const includeReview = query.category === undefined || query.category === 'review';
  const includeSystem = query.category !== 'review';

  if (includeReview) {
    for (const state of listReviewStates()) {
      if (query.snapshotId && state.snapshotId !== query.snapshotId) continue;
      for (const event of state.audit) {
        if (query.runId && event.runId !== query.runId) continue;
        entries.push(reviewEntry(event));
      }
    }
  }
  if (includeSystem) {
    for (const event of listSystemAuditEvents()) {
      if (query.category && event.category !== query.category) continue;
      if (query.snapshotId && event.snapshotId !== query.snapshotId) continue;
      if (query.runId && event.runId !== query.runId) continue;
      entries.push(systemEntry(event));
    }
  }

  entries.sort(
    (left, right) => right.at.localeCompare(left.at) || right.id.localeCompare(left.id),
  );
  const total = entries.length;
  const requested = query.limit === undefined ? AUDIT_LOG_DEFAULT_LIMIT : query.limit;
  const limit = Math.min(AUDIT_LOG_MAX_LIMIT, Math.max(1, Math.floor(requested)));
  return AuditLogResponseSchema.parse({ events: entries.slice(0, limit), total });
}
