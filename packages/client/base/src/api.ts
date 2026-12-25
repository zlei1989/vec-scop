import type {
  CreateRunRequest,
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
  Snapshot,
  SnapshotListResponse,
  SnapshotResponse,
  SnapshotSummary,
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
