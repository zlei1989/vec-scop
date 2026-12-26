import {
  ReviewActionSchema,
  type RunReviewResponse,
} from '@vec-scope/contracts';
import { applyReviewAction, getRunReview } from '@vec-scope/api';
import { json, readSchema, route, type RouteContext } from '../../../_lib/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export const GET = route<RouteContext<{ id: string }>>(async (_request, context) => {
  const { id } = await context.params;
  const body: RunReviewResponse = { review: getRunReview(id) };
  return json(body);
});

export const POST = route<RouteContext<{ id: string }>>(async (request, context) => {
  const { id } = await context.params;
  const action = await readSchema(request, ReviewActionSchema);
  const body: RunReviewResponse = { review: await applyReviewAction(id, action) };
  return json(body);
});
