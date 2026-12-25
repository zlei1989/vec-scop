import type { MlHealthResponse } from '@workbench/contracts';
import { getMlHealthView } from '@workbench/api';
import { json, route } from '../../_lib/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export const GET = route(async () => {
  const body: MlHealthResponse = { health: await getMlHealthView() };
  return json(body);
});
