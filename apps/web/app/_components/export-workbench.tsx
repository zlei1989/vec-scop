'use client';

import {
  runExportDownloadUrl,
  useAuditLog,
  useCorrections,
  useRunExportSummary,
  useRuns,
} from '@vec-scope/base';
import {
  EXPORT_LABEL_SOURCES,
  EXPORT_LABEL_STATUSES,
  EXPORT_LABEL_STATUS_LABELS,
  type AuditLogCategory,
  type AuditLogEntry,
  type CorrectionEntry,
  type ExportLabelStatus,
  type ExportSummary,
} from '@vec-scope/contracts';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  buttonVariants,
  cn,
} from '@vec-scope/ui';
import {
  Download,
  FileJson,
  FolderSearch,
  History,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { formatDateTime, formatFileSize, formatNumber } from '../_lib/format';
import { shortRunId, type UiBadgeTone } from '../_lib/run-ui';
import { EXPORT_STATUS_TONE } from './run-export-card';

const AUDIT_CATEGORY_OPTIONS: Array<{ value: AuditLogCategory | 'all'; label: string }> = [
  { value: 'all', label: '全部类别' },
  { value: 'review', label: '标签复核 / 拆分 / 保护' },
  { value: 'settings', label: 'LLM 设置变更' },
  { value: 'publish', label: '发布预测版本' },
  { value: 'test', label: '测试' },
  { value: 'feedback', label: '人工判定' },
  { value: 'correction', label: '纠错池' },
];

const AUDIT_CATEGORY_LABELS: Record<AuditLogCategory, string> = {
  review: '标签复核',
  settings: '设置',
  publish: '发布',
  test: '测试',
  feedback: '人工判定',
  correction: '纠错',
};

const AUDIT_CATEGORY_TONE: Record<AuditLogCategory, UiBadgeTone> = {
  review: 'primary',
  settings: 'info',
  publish: 'success',
  test: 'outline',
  feedback: 'warning',
  correction: 'danger',
};

const SOURCE_LABELS: Record<string, string> = {
  override: '行级覆写',
  subgroup: '复核子组',
  cluster: '已接受簇标签',
  none: '无（未确认）',
};

const VERDICT_LABELS: Record<string, string> = {
  'wrong-label': '标签不对',
  'new-category': '可能属于新类别',
};

function statusCount(summary: ExportSummary, status: ExportLabelStatus): number {
  switch (status) {
    case 'confirmed':
      return summary.statusCounts.confirmed;
    case 'suggestion-only':
      return summary.statusCounts.suggestionOnly;
    case 'unlabeled':
      return summary.statusCounts.unlabeled;
    default:
      return summary.statusCounts.noise;
  }
}

function AuditEventItem({ event }: { event: AuditLogEntry }) {
  return (
    <li className="rounded-lg border border-border-subtle bg-background/50 px-3 py-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge tone={AUDIT_CATEGORY_TONE[event.category]}>
          {AUDIT_CATEGORY_LABELS[event.category]}
        </Badge>
        <Badge tone="outline">{event.actionLabel}</Badge>
        <span className="text-[11px] tabular-nums text-muted-foreground">
          {formatDateTime(event.at)}
        </span>
        <span className="break-all text-[11px] text-muted-foreground">对象：{event.target}</span>
      </div>
      <p className="mt-1 text-[12px] leading-5 text-foreground/90">{event.summary}</p>
      {event.note ? (
        <p className="mt-0.5 text-[11.5px] leading-5 text-muted-foreground">原因 / 备注：{event.note}</p>
      ) : null}
      <p className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 break-all font-mono text-[10.5px] text-muted-foreground">
        {event.snapshotId ? <span>快照 {event.snapshotId}</span> : null}
        {event.runId ? <span>运行 {event.runId}</span> : null}
        {event.clusterId !== null ? <span>簇 {event.clusterId}</span> : null}
        {event.lineNumber !== null ? <span>行 {event.lineNumber}</span> : null}
        {event.labelId ? <span>标签 {event.labelId}</span> : null}
        {event.predictorId ? <span>预测版本 {event.predictorId}</span> : null}
        {event.testRecordId ? <span>测试记录 {event.testRecordId}</span> : null}
        {event.correctionId ? <span>纠错 {event.correctionId}</span> : null}
        <span>事件 {event.id}</span>
      </p>
    </li>
  );
}

function CorrectionItem({ correction }: { correction: CorrectionEntry }) {
  const corrected = correction.correctedLabelName ?? correction.newLabelName ?? '（未指定）';
  const preview =
    correction.inputFields.content ??
    Object.values(correction.inputFields).find((value) => value.trim().length > 0) ??
    '';
  return (
    <li className="rounded-lg border border-border-subtle bg-background/50 px-3 py-2.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge tone="warning">{VERDICT_LABELS[correction.verdict] ?? correction.verdict}</Badge>
        <Badge tone="neutral">待复核 · pending</Badge>
        <span className="text-[11px] tabular-nums text-muted-foreground">
          {formatDateTime(correction.createdAt)}
        </span>
      </div>
      <p className="mt-1 text-[12.5px] leading-5 text-foreground/90">
        预测「{correction.predictedLabelName ?? '—'}」→ 人工纠正为「{corrected}」
      </p>
      {preview ? (
        <p className="mt-0.5 line-clamp-2 text-[11.5px] leading-5 text-muted-foreground">{preview}</p>
      ) : null}
      {correction.note ? (
        <p className="mt-0.5 text-[11.5px] leading-5 text-muted-foreground">备注：{correction.note}</p>
      ) : null}
      <p className="mt-1 break-all font-mono text-[10.5px] text-muted-foreground">
        纠错 {correction.id} · 测试记录 {correction.testRecordId} · 预测版本 {correction.predictorId}
      </p>
    </li>
  );
}

/** /export 页面：正式标注导出（摘要/预览/下载）+ 统一审计 + 独立纠错池。 */
export function ExportWorkbench({ initialRunId }: { initialRunId: string | null }) {
  const runsQuery = useRuns();
  const runs = runsQuery.data ?? [];
  const completedRuns = runs.filter((run) => run.status === 'completed');
  const [selectedRunId, setSelectedRunId] = useState<string | null>(initialRunId);
  const [category, setCategory] = useState<AuditLogCategory | 'all'>('all');
  const [auditLimit, setAuditLimit] = useState(500);

  useEffect(() => {
    if (selectedRunId && runs.some((run) => run.id === selectedRunId)) return;
    if (completedRuns.length > 0) setSelectedRunId(completedRuns[0]!.id);
  }, [completedRuns, runs, selectedRunId]);

  const exportQuery = useRunExportSummary(selectedRunId);
  const auditQuery = useAuditLog(category, auditLimit);
  const correctionsQuery = useCorrections();
  const corrections = correctionsQuery.data ?? [];

  const summary = exportQuery.data?.summary ?? null;
  const preview = exportQuery.data?.preview ?? [];
  const audit = auditQuery.data;

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader>
          <div>
            <CardTitle>标注 JSONL 导出</CardTitle>
            <CardDescription>
              选择一个已完成的运行，下载标注 JSONL；也可以先看摘要、标签计数与前 20 行预览。导出只读快照、运行与复核状态，不改写任何原字段或版本。
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {runsQuery.error ? (
            <Alert tone="danger" title="运行列表加载失败">
              {runsQuery.error instanceof Error ? runsQuery.error.message : '请稍后重试。'}
              <div className="mt-2">
                <Button variant="outline" onClick={() => void runsQuery.mutate()}>
                  <RotateCcw />
                  重试
                </Button>
              </div>
            </Alert>
          ) : null}

          {runsQuery.isLoading && !runsQuery.data ? (
            <p className="text-[12.5px] text-muted-foreground">正在加载运行…</p>
          ) : completedRuns.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border bg-background/50 px-5 py-8 text-center">
              <p className="text-sm font-medium text-foreground">还没有已完成的运行可以导出</p>
              <p className="mt-1 text-[12.5px] leading-5 text-muted-foreground">
                先到「聚类与标签」上传数据并完成一次运行。未完成的运行不会出现在这里（直接请求导出会返回可读的 409）。
              </p>
              <Link href="/runs" className={cn(buttonVariants({ variant: 'outline' }), 'mt-3')}>
                去聚类与标签
              </Link>
            </div>
          ) : (
            <div className="flex flex-wrap items-end gap-3">
              <div className="min-w-[260px] flex-1">
                <label
                  htmlFor="export-run-select"
                  className="mb-1.5 block text-[12.5px] font-medium text-foreground"
                >
                  选择要导出的运行（仅已完成）
                </label>
                <select
                  id="export-run-select"
                  value={selectedRunId ?? ''}
                  onChange={(event) => setSelectedRunId(event.target.value || null)}
                  className="h-10 w-full rounded-lg border border-border bg-background px-3 text-[13px] text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                >
                  {completedRuns.map((run) => (
                    <option key={run.id} value={run.id}>
                      {shortRunId(run.id)} · {run.snapshot.filename ?? run.snapshot.id} ·{' '}
                      {formatDateTime(run.createdAt)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {selectedRunId ? (
                  <a
                    id="export-download"
                    href={runExportDownloadUrl(selectedRunId)}
                    download={`labels-${selectedRunId}.jsonl`}
                    className={buttonVariants({ variant: 'default' })}
                  >
                    <Download />
                    下载标注 JSONL
                  </a>
                ) : null}
                <Button
                  variant="outline"
                  onClick={() => void exportQuery.mutate()}
                  disabled={exportQuery.isValidating}
                >
                  <RefreshCw className={cn('size-4', exportQuery.isValidating && 'animate-spin')} />
                  刷新摘要
                </Button>
              </div>
            </div>
          )}

          {exportQuery.isLoading && !exportQuery.data ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5" aria-hidden="true">
              {[0, 1, 2, 3, 4].map((index) => (
                <div key={index} className="h-16 animate-pulse rounded-xl bg-border-subtle/70" />
              ))}
            </div>
          ) : null}
          {exportQuery.error ? (
            <Alert tone="danger" title="导出摘要加载失败">
              {exportQuery.error instanceof Error ? exportQuery.error.message : '无法生成导出摘要。'}
            </Alert>
          ) : null}

          {summary ? (
            <>
              <dl className="grid grid-cols-2 gap-3 rounded-xl border border-border-subtle bg-background/70 p-4 sm:grid-cols-5">
                <div>
                  <dt className="text-[11.5px] text-muted-foreground">来源记录（全部有效）</dt>
                  <dd className="mt-0.5 text-[20px] font-semibold tabular-nums text-foreground">
                    {formatNumber(summary.recordCount)}
                  </dd>
                </div>
                {EXPORT_LABEL_STATUSES.map((status) => (
                  <div key={status}>
                    <dt className="text-[11.5px] text-muted-foreground">
                      {EXPORT_LABEL_STATUS_LABELS[status]}
                    </dt>
                    <dd className="mt-0.5 text-[20px] font-semibold tabular-nums text-foreground">
                      {formatNumber(statusCount(summary, status))}
                    </dd>
                  </div>
                ))}
              </dl>

              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[12px] text-muted-foreground">已确认标签</span>
                  {summary.labels.length > 0 ? (
                    summary.labels.map((label) => (
                      <Badge key={label.labelId} tone="success">
                        {label.labelName} · {label.count} 条
                      </Badge>
                    ))
                  ) : (
                    <span className="text-[12.5px] text-muted-foreground">
                      还没有已确认标签：所有行都以未确认状态导出，不会填默认标签。
                    </span>
                  )}
                </div>
                <p className="text-[12px] leading-5 text-muted-foreground">
                  每行 = 一条来源快照记录（按来源文件行号升序）；原顶层字段逐字保留，并附加独立{' '}
                  <code className="rounded bg-border-subtle/60 px-1">__labeling</code>{' '}
                  对象：最终标签（或明确 null）、状态（人工确认 / 仅建议 / 未标注 / 噪声）、簇与子组 ID、来源行号、数据快照与运行版本。
                  仅建议的行会带草稿摘要但 <code>labelId=null</code>；未标注 / 噪声不会丢行。
                </p>
                <p className="break-all font-mono text-[11px] leading-5 text-muted-foreground">
                  runId {summary.runId} · runRevision {summary.runRevision} · snapshotId{' '}
                  {summary.snapshotId} · {formatFileSize(summary.jsonlBytes)} · SHA-256{' '}
                  {summary.jsonlSha256}
                </p>
                <p className="text-[11.5px] text-muted-foreground">
                  测试记录与纠错池保存在独立文件，不会混入正式标注导出。若来源记录本身已有顶层{' '}
                  <code>__labeling</code> 字段，导出会返回 409 并列出冲突行号，不会覆盖原字段。
                </p>
              </div>

              <details className="rounded-xl border border-border-subtle bg-background/50" open>
                <summary className="cursor-pointer select-none px-4 py-3 text-[13px] font-semibold text-foreground">
                  导出行预览（前 {preview.length} 行，共 {summary.recordCount} 行）
                </summary>
                <div className="max-h-[420px] overflow-auto border-t border-border-subtle">
                  <table className="w-full min-w-[820px] border-collapse text-left text-[12px]">
                    <thead className="sticky top-0 bg-surface text-[11.5px] text-muted-foreground">
                      <tr>
                        <th className="px-3 py-2 font-medium">来源行</th>
                        <th className="px-3 py-2 font-medium">簇 / 子组</th>
                        <th className="px-3 py-2 font-medium">状态</th>
                        <th className="px-3 py-2 font-medium">最终标签</th>
                        <th className="px-3 py-2 font-medium">标签来源</th>
                        <th className="px-3 py-2 font-medium">内容预览</th>
                      </tr>
                    </thead>
                    <tbody>
                      {preview.map((row) => (
                        <tr key={row.lineNumber} className="border-t border-border-subtle/70 align-top">
                          <td className="px-3 py-2 tabular-nums text-foreground">{row.lineNumber}</td>
                          <td className="px-3 py-2 text-muted-foreground">
                            {row.clusterId === null ? '—' : row.clusterId === -1 ? '噪声' : `簇 ${row.clusterId}`}
                            {row.subgroupId ? ` / ${row.subgroupId}` : ''}
                          </td>
                          <td className="px-3 py-2">
                            <Badge tone={EXPORT_STATUS_TONE[row.labelStatus]}>
                              {EXPORT_LABEL_STATUS_LABELS[row.labelStatus]}
                            </Badge>
                          </td>
                          <td className="px-3 py-2 text-foreground">
                            {row.labelName ?? <span className="text-muted-foreground">（空）</span>}
                          </td>
                          <td className="px-3 py-2 text-muted-foreground">
                            {SOURCE_LABELS[row.labelSource] ?? row.labelSource}
                          </td>
                          <td className="max-w-[320px] px-3 py-2 text-muted-foreground">
                            <span className="line-clamp-2">{row.text}</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            </>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <CardTitle>
                <span className="inline-flex items-center gap-1.5">
                  <Wrench className="size-4 text-primary" />
                  独立纠错池（待复核，不进入标注导出）
                </span>
              </CardTitle>
              <CardDescription>
                人工判为「标签不对」或「可能属于新类别」的测试会进入这里，状态固定为 pending。纠错不会自动加入训练、改写当前预测版本或聚类。
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <Badge tone="warning">{corrections.length} 条待复核</Badge>
              <Button variant="ghost" onClick={() => void correctionsQuery.mutate()}>
                <RefreshCw className="size-4" />
                刷新
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {correctionsQuery.error ? (
            <Alert tone="danger" title="纠错池加载失败">
              {correctionsQuery.error instanceof Error ? correctionsQuery.error.message : '请稍后重试。'}
            </Alert>
          ) : corrections.length === 0 ? (
            <p className="text-[12.5px] text-muted-foreground">
              纠错池为空。在「测试结果」页把一条结果判为「标签不对」或「可能属于新类别」后会出现在这里。
            </p>
          ) : (
            <ul className="max-h-[360px] space-y-2 overflow-auto pr-1">
              {corrections.map((correction) => (
                <CorrectionItem key={correction.id} correction={correction} />
              ))}
            </ul>
          )}
          <p className="mt-3 text-[12px] leading-5 text-muted-foreground">
            全部测试记录与人工判定仍在 <Link className="text-primary underline" href="/test">测试结果页</Link> 的历史列表里；这里只列出需要复核的纠错条目。
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <CardTitle>
                <span className="inline-flex items-center gap-1.5">
                  <History className="size-4 text-primary" />
                  审计记录（时间、对象、原因）
                </span>
              </CardTitle>
              <CardDescription>
                合并两类来源：复核状态里的标签接受/修改、抽样、种子拆分、锚点与保护对；系统审计日志里的 LLM 设置变更、发布预测版本、测试、人工判定与纠错。API Key 永不写入审计。
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="audit-category" className="text-[12px] text-muted-foreground">
                类别
              </label>
              <select
                id="audit-category"
                value={category}
                onChange={(event) =>
                  setCategory(event.target.value as AuditLogCategory | 'all')
                }
                className="h-9 rounded-lg border border-border bg-background px-2.5 text-[12.5px] text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
              >
                {AUDIT_CATEGORY_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <Button
                variant="ghost"
                onClick={() => void auditQuery.mutate()}
                disabled={auditQuery.isValidating}
              >
                <RefreshCw className={cn('size-4', auditQuery.isValidating && 'animate-spin')} />
                刷新
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {auditQuery.error ? (
            <Alert tone="danger" title="审计记录加载失败">
              {auditQuery.error instanceof Error ? auditQuery.error.message : '请稍后重试。'}
              <div className="mt-2">
                <Button variant="outline" onClick={() => void auditQuery.mutate()}>
                  <RotateCcw />
                  重试
                </Button>
              </div>
            </Alert>
          ) : !audit ? (
            <p className="text-[12.5px] text-muted-foreground">正在加载审计记录…</p>
          ) : audit.events.length === 0 ? (
            <p className="text-[12.5px] text-muted-foreground">
              还没有审计记录。保存 LLM 设置、做一次标签复核、发布并测试后，事件会出现在这里。
            </p>
          ) : (
            <>
              <div className="mb-2 flex flex-wrap items-center gap-2 text-[11.5px] text-muted-foreground">
                <Badge tone="outline">
                  <ShieldCheck className="size-3" />
                  共 {formatNumber(audit.total)} 条，显示最近 {audit.events.length} 条
                </Badge>
                <span>时间倒序；含日期、动作、对象、备注/原因与相关 ID。</span>
              </div>
              <ul className="max-h-[620px] space-y-2 overflow-auto pr-1">
                {audit.events.map((event) => (
                  <AuditEventItem key={event.id} event={event} />
                ))}
              </ul>
              {audit.total > audit.events.length && auditLimit < 2000 ? (
                <div className="mt-3">
                  <Button variant="outline" onClick={() => setAuditLimit(2000)}>
                    <FolderSearch />
                    显示更多（最多 2000 条）
                  </Button>
                </div>
              ) : null}
            </>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="flex flex-wrap items-start gap-3 p-5 text-[12.5px] leading-5 text-muted-foreground">
          <FileJson className="mt-0.5 size-4 shrink-0 text-primary" />
          <div>
            <p className="font-medium text-foreground">导出字段速查</p>
            <p className="mt-1">
              <code>__labeling.labelStatus</code> ∈{' '}
              {EXPORT_LABEL_STATUSES.map((status) => `"${status}"（${EXPORT_LABEL_STATUS_LABELS[status]}）`).join('、')}
              ；<code>__labeling.labelSource</code> ∈ {EXPORT_LABEL_SOURCES.map((source) => `"${source}"`).join('、')}。
              <code>sourceLineNumber</code> 是来源文件从 1 开始的行号；<code>__labeling.suggestion</code>{' '}
              只保存未接受草稿的摘要（<code>labelId</code> 仍为 null）。
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
