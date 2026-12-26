import type { PredictorResponse } from '@vec-scope/contracts';
import { getPredictor } from '@vec-scope/api';
import { json, route, type RouteContext } from '../../_lib/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** 预测版本详情（不含冻结向量大数组；含标签定义、配置、阈值来源与锚点检查结果）。 */
export const GET = route<RouteContext<{ id: string }>>(async (_request, context) => {
  const { id } = await context.params;
  const body: PredictorResponse = { predictor: getPredictor(id) };
  return json(body);
});
