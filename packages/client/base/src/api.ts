import type {
  ImportSnapshotRequest,
  LlmSettingsResponse,
  LlmSettingsUpdate,
  LlmSettingsView,
  Snapshot,
  SnapshotListResponse,
  SnapshotResponse,
  SnapshotSummary,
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
