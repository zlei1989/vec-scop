import {
  ViewPreviewRequestSchema,
  type ViewPreviewResponse,
} from '@vecscope/contracts';
import { previewRunViews } from '@vecscope/api';
import { json, readSchema, route } from '../../_lib/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export const POST = route(async (request) => {
  const input = await readSchema(request, ViewPreviewRequestSchema);
  const body: ViewPreviewResponse = previewRunViews(input);
  return json(body);
});
