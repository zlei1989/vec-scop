import type { SnapshotResponse } from '@vec-scope/contracts';
import { getSnapshot } from '@vec-scope/api';
import { json, route, type RouteContext } from '../../_lib/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export const GET = route<RouteContext<{ id: string }>>(async (_request, context) => {
  const { id } = await context.params;
  const body: SnapshotResponse = { snapshot: getSnapshot(id) };
  return json(body);
});
