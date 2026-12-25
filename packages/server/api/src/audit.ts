import { randomUUID } from 'node:crypto';
import {
  AUDIT_LOG_DEFAULT_LIMIT,
  AUDIT_LOG_MAX_LIMIT,
  AuditLogResponseSchema,
  SYSTEM_AUDIT_SCHEMA_VERSION,
  SystemAuditEventSchema,
  auditActionLabel,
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
    actionLabel: auditActionLabel(event.action),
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
    actionLabel: auditActionLabel(event.action),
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
