import { SplitPreviewRequestSchema, type SplitPreviewResponse } from '@vec-scope/contracts';
import { previewRunSplit } from '@vec-scope/api';
import { json, readSchema, route, type RouteContext } from '../../../_lib/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** 票 04：种子拆分预览。只读、无副作用；确认通过 POST /review 的 apply-split 动作。 */
export const POST = route<RouteContext<{ id: string }>>(async (request, context) => {
  const { id } = await context.params;
  const input = await readSchema(request, SplitPreviewRequestSchema);
  const body: SplitPreviewResponse = { preview: previewRunSplit(id, input) };
  return json(body);
});
