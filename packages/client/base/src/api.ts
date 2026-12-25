import type {
  AuditEventsResponse,
  CreateRunRequest,
  EffectiveLabelsResponse,
  ImportSnapshotRequest,
  LlmSettingsResponse,
  LlmSettingsUpdate,
  LlmSettingsView,
  MlHealthResponse,
  MlHealthView,
  RunDetail,
  RunListResponse,
  RunRecord,
  RunResponse,
  RunReviewResponse,
  RunReviewView,
  ReviewAction,
  Snapshot,
  SnapshotListResponse,
  SnapshotResponse,
  SnapshotSummary,
  SplitPreviewRequest,
  SplitPreviewResponse,
  ViewPreviewRequest,
  ViewPreviewResponse,
} from '@workbench/contracts';
import { httpJson } from './http';

export async function apiListSnapshots(): Promise<SnapshotSummary[]> {
  const body = await httpJson<SnapshotListResponse>('/api/snapshots');
  return body.snapshots;
}

export async function apiGetSnapshot(id: string): Promise<Snapshot> {
  const body = await httpJson<SnapshotResponse>(`/api/snapshots/${encodeURIComponent(id)}`);
  return body.snapshot;
}

export async function apiImportSnapshot(input: ImportSnapshotRequest): Promise<Snapshot> {
  const body = await httpJson<SnapshotResponse>('/api/snapshots', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return body.snapshot;
}

export async function apiGetLlmSettings(): Promise<LlmSettingsView> {
  const body = await httpJson<LlmSettingsResponse>('/api/settings/llm');
  return body.settings;
}

export async function apiSaveLlmSettings(input: LlmSettingsUpdate): Promise<LlmSettingsView> {
  const body = await httpJson<LlmSettingsResponse>('/api/settings/llm', {
    method: 'PUT',
    body: JSON.stringify(input),
  });
  return body.settings;
}

export async function apiListRuns(): Promise<RunRecord[]> {
  const body = await httpJson<RunListResponse>('/api/runs');
  return body.runs;
}

export async function apiGetRun(id: string): Promise<RunDetail> {
  const body = await httpJson<RunResponse>(`/api/runs/${encodeURIComponent(id)}`);
  return body.run;
}

export async function apiCreateRun(input: CreateRunRequest): Promise<RunDetail> {
  const body = await httpJson<RunResponse>('/api/runs', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return body.run;
}

export async function apiRetryRun(id: string): Promise<RunDetail> {
  const body = await httpJson<RunResponse>(`/api/runs/${encodeURIComponent(id)}/retry`, {
    method: 'POST',
  });
  return body.run;
}

export async function apiGetRunReview(id: string): Promise<RunReviewView> {
  const body = await httpJson<RunReviewResponse>(
    `/api/runs/${encodeURIComponent(id)}/review`,
  );
  return body.review;
}

export async function apiApplyReviewAction(
  id: string,
  action: ReviewAction,
): Promise<RunReviewView> {
  const body = await httpJson<RunReviewResponse>(
    `/api/runs/${encodeURIComponent(id)}/review`,
    { method: 'POST', body: JSON.stringify(action) },
  );
  return body.review;
}

export async function apiGetRunAudit(id: string): Promise<AuditEventsResponse> {
  return httpJson<AuditEventsResponse>(`/api/runs/${encodeURIComponent(id)}/audit`);
}

/** 票 04：种子拆分预览（只读，无副作用；确认走 apiApplyReviewAction 的 apply-split）。 */
export async function apiPreviewRunSplit(
  id: string,
  input: SplitPreviewRequest,
): Promise<SplitPreviewResponse['preview']> {
  const body = await httpJson<SplitPreviewResponse>(
    `/api/runs/${encodeURIComponent(id)}/split-preview`,
    { method: 'POST', body: JSON.stringify(input) },
  );
  return body.preview;
}

export async function apiGetEffectiveLabels(id: string): Promise<EffectiveLabelsResponse> {
  return httpJson<EffectiveLabelsResponse>(
    `/api/runs/${encodeURIComponent(id)}/effective-labels`,
  );
}

export async function apiPreviewRunViews(input: ViewPreviewRequest): Promise<ViewPreviewResponse> {
  return httpJson<ViewPreviewResponse>('/api/runs/preview', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function apiGetMlHealth(): Promise<MlHealthView> {
  const body = await httpJson<MlHealthResponse>('/api/ml/health');
  return body.health;
}
