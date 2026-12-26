import {
  AuditLogCategorySchema,
  AUDIT_LOG_CATEGORIES,
  type AuditLogCategory,
} from '@vec-scope/contracts';
import { getAuditLog, ServiceError } from '@vec-scope/api';
import { json, route } from '../_lib/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * 票 06：统一审计（复核/拆分/保护 + 设置/发布/测试/判定/纠错），时间倒序。
 * 查询参数：category（review|settings|publish|test|feedback|correction）、
 * snapshotId、runId、limit（默认 500，最大 2000）。
 */
export const GET = route(async (request) => {
  const url = new URL(request.url);
  const rawCategory = url.searchParams.get('category');
  let category: AuditLogCategory | undefined;
  if (rawCategory) {
    const parsed = AuditLogCategorySchema.safeParse(rawCategory);
    if (!parsed.success) {
      throw new ServiceError(
        'VALIDATION',
        `category 参数不合法，可选值：${AUDIT_LOG_CATEGORIES.join('、')}。`,
      );
    }
    category = parsed.data;
  }
  const rawLimit = url.searchParams.get('limit');
  let limit: number | undefined;
  if (rawLimit !== null && rawLimit !== '') {
    const parsed = Number(rawLimit);
    if (!Number.isInteger(parsed) || parsed < 1) {
      throw new ServiceError('VALIDATION', 'limit 参数必须是正整数。');
    }
    limit = parsed;
  }
  const snapshotId = url.searchParams.get('snapshotId')?.trim() || undefined;
  const runId = url.searchParams.get('runId')?.trim() || undefined;
  return json(
    getAuditLog({
      ...(category ? { category } : {}),
      ...(snapshotId ? { snapshotId } : {}),
      ...(runId ? { runId } : {}),
      ...(limit !== undefined ? { limit } : {}),
    }),
  );
});
