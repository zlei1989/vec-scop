import { ImportSnapshotRequestSchema, type SnapshotListResponse, type SnapshotResponse } from '@workbench/contracts';
import { importSnapshot, listSnapshots } from '@workbench/api';
import { json, readSchema, route } from '../_lib/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export const GET = route(async () => {
  const body: SnapshotListResponse = { snapshots: listSnapshots() };
  return json(body);
});

export const POST = route(async (request) => {
  const input = await readSchema(request, ImportSnapshotRequestSchema);
  const snapshot = importSnapshot(input);
  const body: SnapshotResponse = { snapshot };
  return json(body, 201);
});
