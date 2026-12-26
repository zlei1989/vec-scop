import type { AuditEventsResponse } from '@vecscope/contracts';
import { getRunAudit } from '@vecscope/api';
import { json, route, type RouteContext } from '../../../_lib/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export const GET = route<RouteContext<{ id: string }>>(async (_request, context) => {
  const { id } = await context.params;
  const body: AuditEventsResponse = getRunAudit(id);
  return json(body);
});
