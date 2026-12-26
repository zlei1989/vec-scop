import { TestFeedbackSchema, type TestFeedbackResponse } from '@vec-scope/contracts';
import { recordTestFeedback } from '@vec-scope/api';
import { json, readSchema, route, type RouteContext } from '../../../_lib/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** 票 05：记录人工判定（正确 / 标签不对 / 可能属于新类别 / 无法判断），必要时写入纠错池。 */
export const POST = route<RouteContext<{ id: string }>>(async (request, context) => {
  const { id } = await context.params;
  const input = await readSchema(request, TestFeedbackSchema);
  const body: TestFeedbackResponse = recordTestFeedback(id, input);
  return json(body, 201);
});
