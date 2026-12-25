import type {
  AuditEventsResponse,
  AuditLogCategory,
  AuditLogResponse,
  CorrectionEntry,
  CorrectionListResponse,
  CreateRunRequest,
  EffectiveLabelsResponse,
  ExportSummaryResponse,
  ImportSnapshotRequest,
  LlmSettingsResponse,
  LlmSettingsUpdate,
  LlmSettingsView,
  MlHealthResponse,
  MlHealthView,
  PredictRequest,
  PredictResponse,
  PredictorDetail,
  PredictorListResponse,
  PredictorResponse,
  PredictorSummary,
  RunDetail,
  RunListResponse,
  RunPreflightReport,
  RunPreflightRequest,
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
  TestFeedback,
  TestFeedbackResponse,
  TestHistoryFilter,
  TestRecordListResponse,
  TestRecordView,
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

export async function apiCancelRun(id: string): Promise<RunDetail> {
  const body = await httpJson<RunResponse>(`/api/runs/${encodeURIComponent(id)}/cancel`, {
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

export async function apiPreflightRun(input: RunPreflightRequest): Promise<RunPreflightReport> {
  return httpJson<RunPreflightReport>('/api/runs/preflight', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function apiGetMlHealth(): Promise<MlHealthView> {
  const body = await httpJson<MlHealthResponse>('/api/ml/health');
  return body.health;
}

/** ---------- 票 05：预测版本 / 在线预测 / 测试记录 / 反馈 / 纠错池 ---------- */

export async function apiListPredictors(): Promise<PredictorSummary[]> {
  const body = await httpJson<PredictorListResponse>('/api/predictors');
  return body.predictors;
}

export async function apiGetPredictor(id: string): Promise<PredictorDetail> {
  const body = await httpJson<PredictorResponse>(`/api/predictors/${encodeURIComponent(id)}`);
  return body.predictor;
}

export async function apiPublishPredictor(runId: string): Promise<PredictorDetail> {
  const body = await httpJson<PredictorResponse>('/api/predictors', {
    method: 'POST',
    body: JSON.stringify({ runId }),
  });
  return body.predictor;
}

export async function apiPredict(
  predictorId: string,
  input: PredictRequest,
): Promise<TestRecordView> {
  const body = await httpJson<PredictResponse>(
    `/api/predictors/${encodeURIComponent(predictorId)}/predict`,
    { method: 'POST', body: JSON.stringify(input) },
  );
  return body.record;
}

export async function apiListTestRecords(options?: {
  filter?: TestHistoryFilter;
  predictorId?: string;
}): Promise<TestRecordView[]> {
  const params = new URLSearchParams();
  if (options?.filter && options.filter !== 'all') params.set('filter', options.filter);
  if (options?.predictorId) params.set('predictorId', options.predictorId);
  const query = params.toString();
  const body = await httpJson<TestRecordListResponse>(
    `/api/test-records${query ? `?${query}` : ''}`,
  );
  return body.records;
}

export async function apiGetTestRecord(id: string): Promise<TestRecordView> {
  const body = await httpJson<{ record: TestRecordView }>(
    `/api/test-records/${encodeURIComponent(id)}`,
  );
  return body.record;
}

export async function apiRecordTestFeedback(
  recordId: string,
  feedback: TestFeedback,
): Promise<TestFeedbackResponse> {
  return httpJson<TestFeedbackResponse>(
    `/api/test-records/${encodeURIComponent(recordId)}/feedback`,
    { method: 'POST', body: JSON.stringify(feedback) },
  );
}

export async function apiListCorrections(): Promise<CorrectionEntry[]> {
  const body = await httpJson<CorrectionListResponse>('/api/corrections');
  return body.corrections;
}

/** ---------- 票 06：标注导出与统一审计 ---------- */

/** 导出的 JSONL 下载地址（GET 会返回 attachment；页面用普通链接即可）。 */
export function runExportDownloadUrl(runId: string): string {
  return `/api/runs/${encodeURIComponent(runId)}/export`;
}

export async function apiGetRunExportSummary(runId: string): Promise<ExportSummaryResponse> {
  return httpJson<ExportSummaryResponse>(
    `/api/runs/${encodeURIComponent(runId)}/export?summary=1`,
  );
}

export async function apiGetAuditLog(options?: {
  category?: AuditLogCategory;
  snapshotId?: string;
  runId?: string;
  limit?: number;
}): Promise<AuditLogResponse> {
  const params = new URLSearchParams();
  if (options?.category) params.set('category', options.category);
  if (options?.snapshotId) params.set('snapshotId', options.snapshotId);
  if (options?.runId) params.set('runId', options.runId);
  if (options?.limit !== undefined) params.set('limit', String(options.limit));
  const query = params.toString();
  return httpJson<AuditLogResponse>(`/api/audit${query ? `?${query}` : ''}`);
}
