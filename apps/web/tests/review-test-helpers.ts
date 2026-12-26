import { createRun, waitForRunToFinish } from '@vec-scope/api';
import type {
  CreateRunRequest,
  EffectiveLabelsResponse,
  RunDetail,
  RunReviewView,
  ReviewAction,
  AuditEventsResponse,
} from '@vec-scope/contracts';
import { expect } from 'vitest';
import { jsonRequest } from './helpers';
import { defaultRunRequest, importSampleSnapshot } from './run-fixtures';
import {
  GET as getReviewRoute,
  POST as reviewActionRoute,
} from '../app/api/runs/[id]/review/route';
import { GET as getAuditRoute } from '../app/api/runs/[id]/audit/route';
import { GET as getEffectiveLabelsRoute } from '../app/api/runs/[id]/effective-labels/route';

export function reviewContext(id: string) {
  return { params: Promise.resolve({ id }) };
}

export async function createCompletedRun(
  count = 24,
  override: Partial<CreateRunRequest> = {},
): Promise<RunDetail> {
  const snapshot = importSampleSnapshot(count);
  const request = { ...defaultRunRequest(snapshot.id), ...override };
  const created = await createRun(request);
  const completed = await waitForRunToFinish(created.id, { timeoutMs: 15_000 });
  expect(completed.status).toBe('completed');
  return completed;
}

export async function getReview(id: string): Promise<RunReviewView> {
  const response = await getReviewRoute(
    new Request(`http://localhost/api/runs/${id}/review`),
    reviewContext(id),
  );
  expect(response.status).toBe(200);
  return ((await response.json()) as { review: RunReviewView }).review;
}

export async function actOnReview(id: string, action: ReviewAction | unknown) {
  const response = await reviewActionRoute(
    jsonRequest(`http://localhost/api/runs/${id}/review`, action),
    reviewContext(id),
  );
  return {
    status: response.status,
    body: (await response.json()) as { review?: RunReviewView; error?: string },
  };
}

export async function getAudit(id: string): Promise<AuditEventsResponse> {
  const response = await getAuditRoute(
    new Request(`http://localhost/api/runs/${id}/audit`),
    reviewContext(id),
  );
  expect(response.status).toBe(200);
  return (await response.json()) as AuditEventsResponse;
}

export async function getEffectiveLabels(id: string): Promise<EffectiveLabelsResponse> {
  const response = await getEffectiveLabelsRoute(
    new Request(`http://localhost/api/runs/${id}/effective-labels`),
    reviewContext(id),
  );
  expect(response.status).toBe(200);
  return (await response.json()) as EffectiveLabelsResponse;
}

/** 从评审视图里找样本集（测试辅助；不改变行为）。 */
export function sampleLineNumbers(view: RunReviewView, clusterId: number): number[] {
  const cluster = view.clusters.find((candidate) => candidate.clusterId === clusterId);
  expect(cluster?.samples).not.toBeNull();
  return cluster?.samples?.items.map((item) => item.lineNumber) ?? [];
}
