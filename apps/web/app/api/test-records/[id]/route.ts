import type { TestRecordResponse } from '@vec-scope/contracts';
import { getTestRecord } from '@vec-scope/api';
import { json, route, type RouteContext } from '../../_lib/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** 单条不可变测试记录（含人工判定，如有）。 */
export const GET = route<RouteContext<{ id: string }>>(async (_request, context) => {
  const { id } = await context.params;
  const body: TestRecordResponse = { record: getTestRecord(id) };
  return json(body);
});
