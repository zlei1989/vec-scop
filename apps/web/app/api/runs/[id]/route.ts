import type { RunResponse } from '@vecscope/contracts';
import { getRunDetail } from '@vecscope/api';
import { json, route, type RouteContext } from '../../_lib/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export const GET = route<RouteContext<{ id: string }>>(async (_request, context) => {
  const { id } = await context.params;
  const body: RunResponse = { run: getRunDetail(id) };
  return json(body);
});
