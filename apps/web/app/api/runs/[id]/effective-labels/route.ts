import type { EffectiveLabelsResponse } from '@workbench/contracts';
import { getEffectiveLabels } from '@workbench/api';
import { json, route, type RouteContext } from '../../../_lib/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export const GET = route<RouteContext<{ id: string }>>(async (_request, context) => {
  const { id } = await context.params;
  const body: EffectiveLabelsResponse = { runId: id, assignments: getEffectiveLabels(id) };
  return json(body);
});
