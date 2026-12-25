import {
  CreateRunRequestSchema,
  type RunListResponse,
  type RunResponse,
} from '@workbench/contracts';
import { createRun, listRuns } from '@workbench/api';
import { json, readSchema, route } from '../_lib/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export const GET = route(async () => {
  const body: RunListResponse = { runs: listRuns() };
  return json(body);
});

export const POST = route(async (request) => {
  const input = await readSchema(request, CreateRunRequestSchema);
  const run = await createRun(input);
  const body: RunResponse = { run };
  return json(body, 201);
});
