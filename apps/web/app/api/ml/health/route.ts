import type { MlHealthResponse } from '@vecscope/contracts';
import { getMlHealthView } from '@vecscope/api';
import { json, route } from '../../_lib/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export const GET = route(async () => {
  const body: MlHealthResponse = { health: await getMlHealthView() };
  return json(body);
});
