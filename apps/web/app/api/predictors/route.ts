import {
  PublishPredictorRequestSchema,
  type PredictorListResponse,
  type PredictorResponse,
} from '@vec-scope/contracts';
import { listPredictors, publishPredictor } from '@vec-scope/api';
import { json, readSchema, route } from '../_lib/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** 票 05：预测版本列表（最新在前）与从运行发布新版本。 */
export const GET = route(async () => {
  const body: PredictorListResponse = { predictors: listPredictors() };
  return json(body);
});

export const POST = route(async (request) => {
  const input = await readSchema(request, PublishPredictorRequestSchema);
  const body: PredictorResponse = { predictor: publishPredictor(input.runId) };
  return json(body, 201);
});
