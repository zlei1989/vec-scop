import type { RetryRunResponse } from '@workbench/contracts';
import { retryRun } from '@workbench/api';
import { json, route, type RouteContext } from '../../../_lib/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export const POST = route<RouteContext<{ id: string }>>(async (_request, context) => {
  const { id } = await context.params;
  const body: RetryRunResponse = { run: await retryRun(id) };
  return json(body, 202);
});
