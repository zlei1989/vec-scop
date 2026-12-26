import type { RunResponse } from '@vec-scope/contracts';
import { cancelRun } from '@vec-scope/api';
import { json, route, type RouteContext } from '../../../_lib/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** 协作式取消：请求在当前阶段的安全边界生效，总是返回最新运行状态。 */
export const POST = route<RouteContext<{ id: string }>>(async (_request, context) => {
  const { id } = await context.params;
  const body: RunResponse = { run: cancelRun(id) };
  return json(body, 202);
});
