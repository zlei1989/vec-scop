'use client';

import type {
  LlmSettingsView,
  MlHealthView,
  RunDetail,
  RunRecord,
  RunReviewView,
  Snapshot,
  SnapshotSummary,
  RunStreamPayload,
} from '@workbench/contracts';
import useSWR from 'swr';
import {
  apiGetLlmSettings,
  apiGetMlHealth,
  apiGetRun,
  apiGetRunReview,
  apiGetSnapshot,
  apiListRuns,
  apiListSnapshots,
} from './api';
import { useEffect, useRef } from 'react';

export const snapshotsKey = 'api:snapshots';
export const llmSettingsKey = 'api:settings:llm';
export const runsKey = 'api:runs';
export const mlHealthKey = 'api:ml:health';
export const runReviewKey = (id: string) => ['api:run-review', id] as const;

const isActiveRun = (run: { status: string } | undefined | null): boolean =>
  run?.status === 'queued' || run?.status === 'running';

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

export function useMlHealth() {
  return useSWR<MlHealthView>(mlHealthKey, apiGetMlHealth, {
    refreshInterval: 6000,
    shouldRetryOnError: false,
  });
}

export function useRuns() {
  return useSWR<RunRecord[]>(runsKey, apiListRuns, {
    refreshInterval: (latest) => (latest?.some(isActiveRun) ? 1500 : 4000),
  });
}

/** 首屏/兜底轮询；详情页同时用 useRunStream 接收 SSE 的实时阶段推送。 */
export function useRun(id: string | null | undefined, fallbackData?: RunDetail) {
  return useSWR<RunDetail>(
    id ? ['api:run', id] : null,
    () => apiGetRun(id as string),
    {
      fallbackData,
      refreshInterval: (latest) => (isActiveRun(latest) ? 3000 : 0),
    },
  );
}

/**
 * 运行复核视图：簇样本、LLM 建议草稿、确认标签、行级覆写、标签体系与审计。
 * 不轮询；页面上的复核动作会把响应里的完整 review 写回 SWR（mutate）。
 */
export function useRunReview(
  id: string | null | undefined,
  enabled = true,
  fallbackData?: RunReviewView,
) {
  return useSWR<RunReviewView>(
    id && enabled ? runReviewKey(id) : null,
    () => apiGetRunReview(id as string),
    { fallbackData, shouldRetryOnError: false },
  );
}

/**
 * 订阅 /api/runs/[id]/stream 的 SSE 事件（event: run）。
 * EventSource 自带断线重连；收到事件后由页面用 mutate(payload.run, {revalidate:false}) 更新详情。
 */
export function useRunStream(
  id: string | null | undefined,
  onRun: (run: RunDetail) => void,
): void {
  const handler = useRef(onRun);
  handler.current = onRun;
  useEffect(() => {
    if (!id || typeof EventSource === 'undefined') return;
    const source = new EventSource(`/api/runs/${encodeURIComponent(id)}/stream`);
    const listener = (event: Event) => {
      try {
        const payload = JSON.parse((event as MessageEvent).data as string) as RunStreamPayload;
        if (payload?.run?.id === id) handler.current(payload.run);
      } catch {
        /* 忽略无法解析的事件，等待下一个 revision */
      }
    };
    source.addEventListener('run', listener);
    return () => {
      source.removeEventListener('run', listener);
      source.close();
    };
  }, [id]);
}
