import type { CorrectionListResponse } from '@vec-scope/contracts';
import { listCorrections } from '@vec-scope/api';
import { json, route } from '../_lib/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** 独立纠错池（待复核）：只来自「标签不对」「可能属于新类别」的人工判定。 */
export const GET = route(async () => {
  const body: CorrectionListResponse = { corrections: listCorrections() };
  return json(body);
});
