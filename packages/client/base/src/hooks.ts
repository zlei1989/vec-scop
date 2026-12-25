'use client';

import type {
  AuditLogCategory,
  AuditLogResponse,
  CorrectionEntry,
  ExportSummaryResponse,
  LlmSettingsView,
  MlHealthView,
  PredictorDetail,
  PredictorSummary,
  RunDetail,
  RunRecord,
  RunReviewView,
  Snapshot,
  SnapshotSummary,
  RunStreamPayload,
  TestHistoryFilter,
  TestRecordView,
} from '@workbench/contracts';
import useSWR, { mutate as swrMutate } from 'swr';
import {
  apiGetAuditLog,
  apiGetLlmSettings,
  apiGetMlHealth,
  apiGetPredictor,
  apiGetRun,
  apiGetRunExportSummary,
  apiGetRunReview,
  apiGetSnapshot,
  apiListCorrections,
  apiListPredictors,
  apiListRuns,
  apiListSnapshots,
  apiListTestRecords,
} from './api';
import { useEffect, useRef } from 'react';

export const snapshotsKey = 'api:snapshots';
export const llmSettingsKey = 'api:settings:llm';
export const runsKey = 'api:runs';
export const mlHealthKey = 'api:ml:health';
export const runReviewKey = (id: string) => ['api:run-review', id] as const;
export const predictorsKey = 'api:predictors';
export const predictorKey = (id: string) => ['api:predictor', id] as const;
export const testRecordsKey = (filter: TestHistoryFilter, predictorId?: string | null) =>
  ['api:test-records', filter, predictorId ?? null] as const;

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

/** 票 05：已发布预测版本（列表默认最新在前；发布后由页面 mutate 刷新）。 */
export function usePredictors() {
  return useSWR<PredictorSummary[]>(predictorsKey, apiListPredictors, {
    refreshInterval: 8000,
    shouldRetryOnError: false,
  });
}

/** 票 05：单个预测版本详情（标签定义、视角、阈值来源、锚点检查；不含向量）。 */
export function usePredictor(id: string | null | undefined) {
  return useSWR<PredictorDetail>(id ? predictorKey(id) : null, () => apiGetPredictor(id as string), {
    shouldRetryOnError: false,
  });
}

/** 票 05：测试历史（默认时间倒序；filter=all|incorrect|uncertain|unjudged）。 */
export function useTestRecords(
  filter: TestHistoryFilter = 'all',
  predictorId?: string | null,
) {
  return useSWR<TestRecordView[]>(
    testRecordsKey(filter, predictorId),
    () => apiListTestRecords({ filter, predictorId: predictorId ?? undefined }),
    { shouldRetryOnError: false },
  );
}

/** 票 06：某次运行的标注导出摘要 + 预览（前 20 行）。 */
export const exportSummaryKey = (runId: string) => ['api:run-export-summary', runId] as const;
export function useRunExportSummary(runId: string | null | undefined) {
  return useSWR<ExportSummaryResponse>(
    runId ? exportSummaryKey(runId) : null,
    () => apiGetRunExportSummary(runId as string),
    { shouldRetryOnError: false },
  );
}

/** 复核动作改变标签/覆写后，让运行页底部的导出摘要重新验证（key 与 useRunExportSummary 一致）。 */
export function revalidateExportSummary(runId: string) {
  return swrMutate(exportSummaryKey(runId));
}

/** 票 06：统一审计（复核 + 设置/发布/测试/判定/纠错）；category 为 all 表示全部类别。 */
export const auditLogKey = (category: AuditLogCategory | 'all', limit: number) =>
  ['api:audit-log', category, limit] as const;
export function useAuditLog(category: AuditLogCategory | 'all' = 'all', limit = 500) {
  return useSWR<AuditLogResponse>(
    auditLogKey(category, limit),
    () => apiGetAuditLog({ ...(category === 'all' ? {} : { category }), limit }),
    { shouldRetryOnError: false },
  );
}

/** 票 06：独立纠错池（只读；不进入正式导出）。 */
export function useCorrections() {
  return useSWR<CorrectionEntry[]>('api:corrections', apiListCorrections, {
    shouldRetryOnError: false,
  });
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
