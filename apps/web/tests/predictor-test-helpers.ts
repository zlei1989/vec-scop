import type {
  CorrectionListResponse,
  CorrectionEntry,
  PredictorDetail,
  PredictorListResponse,
  PredictorPublishBlocker,
  PredictorSummary,
  TestFeedback,
  TestFeedbackResponse,
  TestRecordListResponse,
  TestRecordView,
} from '@vec-scope/contracts';
import { POST as publishRoute, GET as listPredictorsRoute } from '../app/api/predictors/route';
import { GET as getPredictorRoute } from '../app/api/predictors/[id]/route';
import { POST as predictRoute } from '../app/api/predictors/[id]/predict/route';
import { GET as listRecordsRoute } from '../app/api/test-records/route';
import { GET as getRecordRoute } from '../app/api/test-records/[id]/route';
import { POST as feedbackRoute } from '../app/api/test-records/[id]/feedback/route';
import { GET as correctionsRoute } from '../app/api/corrections/route';
import { jsonRequest } from './helpers';

/** 票 05：直接调用 Next 路由处理器的公开 HTTP 契约测试辅助（不经过浏览器）。 */

function context(id: string) {
  return { params: Promise.resolve({ id }) };
}

export interface ErrorBody {
  error?: string;
  context?: { blockers?: PredictorPublishBlocker[] } | null;
}

async function readBody<T>(response: Response): Promise<T & ErrorBody> {
  return (await response.json()) as T & ErrorBody;
}

export async function publishViaRoute(runId: string) {
  const response = await publishRoute(
    jsonRequest('http://localhost/api/predictors', { runId }),
  );
  return {
    status: response.status,
    body: await readBody<{ predictor?: PredictorDetail }>(response),
  };
}

export async function listPredictorsViaRoute() {
  const response = await listPredictorsRoute();
  return {
    status: response.status,
    body: await readBody<PredictorListResponse>(response),
  };
}

export async function getPredictorViaRoute(id: string) {
  const response = await getPredictorRoute(
    new Request(`http://localhost/api/predictors/${id}`),
    context(id),
  );
  return {
    status: response.status,
    body: await readBody<{ predictor?: PredictorDetail }>(response),
  };
}

export async function predictViaRoute(predictorId: string, fields: Record<string, string>) {
  const response = await predictRoute(
    jsonRequest(`http://localhost/api/predictors/${predictorId}/predict`, { fields }),
    context(predictorId),
  );
  return {
    status: response.status,
    body: await readBody<{ record?: TestRecordView }>(response),
  };
}

export async function listRecordsViaRoute(query = '') {
  const response = await listRecordsRoute(
    new Request(`http://localhost/api/test-records${query}`),
  );
  return {
    status: response.status,
    body: await readBody<TestRecordListResponse>(response),
  };
}

export async function getRecordViaRoute(id: string) {
  const response = await getRecordRoute(
    new Request(`http://localhost/api/test-records/${id}`),
    context(id),
  );
  return {
    status: response.status,
    body: await readBody<{ record?: TestRecordView }>(response),
  };
}

export async function feedbackViaRoute(id: string, feedback: TestFeedback | unknown) {
  const response = await feedbackRoute(
    jsonRequest(`http://localhost/api/test-records/${id}/feedback`, feedback),
    context(id),
  );
  return {
    status: response.status,
    body: await readBody<TestFeedbackResponse>(response),
  };
}

export async function correctionsViaRoute() {
  const response = await correctionsRoute();
  return {
    status: response.status,
    body: await readBody<CorrectionListResponse>(response),
  };
}

export function summaryOf(predictors: PredictorSummary[], id: string): PredictorSummary {
  const found = predictors.find((predictor) => predictor.id === id);
  if (!found) throw new Error(`未找到预测版本摘要：${id}`);
  return found;
}

export function correctionsForTest(
  corrections: CorrectionEntry[],
  testRecordId: string,
): CorrectionEntry | undefined {
  return corrections.find((correction) => correction.testRecordId === testRecordId);
}
