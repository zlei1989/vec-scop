import { PredictRequestSchema, type PredictResponse } from '@workbench/contracts';
import { predictWithPredictor } from '@workbench/api';
import { json, readSchema, route, type RouteContext } from '../../../_lib/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** 票 05：用指定不可变预测版本预测自由输入，并保存一条不可变测试记录。 */
export const POST = route<RouteContext<{ id: string }>>(async (request, context) => {
  const { id } = await context.params;
  const input = await readSchema(request, PredictRequestSchema);
  const body: PredictResponse = { record: await predictWithPredictor(id, input) };
  return json(body, 201);
});
