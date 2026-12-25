'use client';

import type { LlmSettingsView, Snapshot, SnapshotSummary } from '@workbench/contracts';
import useSWR from 'swr';
import { apiGetLlmSettings, apiGetSnapshot, apiListSnapshots } from './api';

export const snapshotsKey = 'api:snapshots';
export const llmSettingsKey = 'api:settings:llm';

export function useSnapshots() {
  return useSWR<SnapshotSummary[]>(snapshotsKey, apiListSnapshots);
}

export function useSnapshot(id: string | null | undefined, fallbackData?: Snapshot) {
  return useSWR<Snapshot>(
    id ? ['api:snapshot', id] : null,
    () => apiGetSnapshot(id as string),
    { fallbackData },
  );
}

export function useLlmSettings() {
  return useSWR<LlmSettingsView>(llmSettingsKey, apiGetLlmSettings);
}
