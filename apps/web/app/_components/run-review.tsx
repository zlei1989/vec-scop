'use client';

import {
  apiApplyReviewAction,
  apiPreviewRunSplit,
  revalidateExportSummary,
  useRunReview,
} from '@vec-scope/base';
import type {
  AuditAction,
  AuditEvent,
  ClusterReviewView,
  LabelDefinition,
  LlmSuggestion,
  ProtectedPairView,
  ProtectionReport,
  ReviewAction,
  ReviewSample,
  ReviewSubgroup,
  RowOverride,
  RunDetail,
  RunReviewView,
  SampleReason,
  SplitPreview,
  SplitSideInput,
  SuggestionAttempt,
} from '@vec-scope/contracts';
import { auditActionLabel } from '@vec-scope/contracts';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Label,
  Textarea,
  cn,
} from '@vec-scope/ui';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronRight,
  CircleDashed,
  Edit3,
  Info,
  Loader2,
  Plus,
  RefreshCw,
  Scissors,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Tag,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { formatDateTime } from '../_lib/format';
import {
  clusterColor,
  clusterLabel,
  formatProbability,
  type UiBadgeTone,
} from '../_lib/run-ui';
import { PredictorPublishPanel } from './predictor-publish-panel';

import { auditTone, optionalNote } from './review-shared';
import { ConditionList } from './review-label-parts';
import { ClusterReviewPanel } from './review-cluster-panel';
import { ProtectionPanel } from './review-protection-panel';

function OverviewPanel({
  run,
  review,
  onSelectCluster,
}: {
  run: RunDetail;
  review: RunReviewView;
  onSelectCluster: (clusterId: number) => void;
}) {
  const labelById = new Map(review.labels.map((label) => [label.id, label]));
  const clusterViewById = new Map(review.clusters.map((cluster) => [cluster.clusterId, cluster]));
  const labelUsage = new Map<string, number>();
  for (const cluster of review.clusters) {
    if (cluster.labelId) labelUsage.set(cluster.labelId, (labelUsage.get(cluster.labelId) ?? 0) + 1);
  }
  const acceptedClusters = review.clusters.filter((cluster) => cluster.labelId !== null).length;
  const pendingDrafts = review.clusters.filter((cluster) => cluster.activeSuggestionId !== null).length;
  const noiseOverrides = review.noise.filter((row) => row.overridden).length;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-border-subtle bg-background/60 px-3 py-2.5">
          <div className="text-[11.5px] text-muted-foreground">已确认簇</div>
          <div className="mt-0.5 text-[18px] font-semibold tabular-nums text-foreground">
            {acceptedClusters}
            <span className="text-[12px] font-normal text-muted-foreground"> / {review.clusters.length}</span>
          </div>
        </div>
        <div className="rounded-xl border border-border-subtle bg-background/60 px-3 py-2.5">
          <div className="text-[11.5px] text-muted-foreground">待复核建议草稿</div>
          <div className="mt-0.5 text-[18px] font-semibold tabular-nums text-foreground">{pendingDrafts}</div>
        </div>
        <div className="rounded-xl border border-border-subtle bg-background/60 px-3 py-2.5">
          <div className="text-[11.5px] text-muted-foreground">标签体系</div>
          <div className="mt-0.5 text-[18px] font-semibold tabular-nums text-foreground">{review.labels.length}</div>
        </div>
        <div className="rounded-xl border border-border-subtle bg-background/60 px-3 py-2.5">
          <div className="text-[11.5px] text-muted-foreground">噪声人工处理</div>
          <div className="mt-0.5 text-[18px] font-semibold tabular-nums text-foreground">
            {noiseOverrides}
            <span className="text-[12px] font-normal text-muted-foreground"> / {review.noise.length}</span>
          </div>
        </div>
      </div>

      <section>
        <h4 className="text-[13px] font-semibold text-foreground">簇复核进度</h4>
        <p className="mt-0.5 text-[12px] text-muted-foreground">
          点击任意簇进入样本、建议与人工复核；点击上方散点或「簇与噪声」列表也会同步选中。
        </p>
        <ul className="mt-2 grid gap-2 md:grid-cols-2">
          {run.clusters.map((cluster) => {
            const view = clusterViewById.get(cluster.id);
            const label = view?.labelId ? labelById.get(view.labelId) : undefined;
            const draft = view?.activeSuggestionId
              ? view.attempts.find((attempt) => attempt.id === view.activeSuggestionId)
              : undefined;
            return (
              <li key={cluster.id}>
                <button
                  type="button"
                  onClick={() => onSelectCluster(cluster.id)}
                  className="flex w-full items-center gap-2.5 rounded-xl border border-border-subtle bg-background/50 px-3 py-2.5 text-left transition-colors hover:border-primary/35 hover:bg-primary-soft/30"
                >
                  <span
                    className="inline-block size-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: clusterColor(cluster.id) }}
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[12.5px] font-semibold text-foreground">
                        {clusterLabel(cluster.id)}
                      </span>
                      <span className="text-[11.5px] text-muted-foreground">{cluster.size} 条</span>
                      {label ? (
                        <Badge tone="success">已确认：{label.name}</Badge>
                      ) : draft ? (
                        <Badge tone="warning">建议草稿待复核</Badge>
                      ) : (
                        <Badge tone="neutral">未复核</Badge>
                      )}
                    </span>
                    <span className="mt-1 block text-[11.5px] leading-4 text-muted-foreground">
                      {label?.definition
                        ? label.definition
                        : draft?.suggestion
                          ? `草稿建议：${draft.suggestion.name}`
                          : '还没有确认标签'}
                    </span>
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="border-t border-border-subtle pt-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-[13px] font-semibold text-foreground">数据集标签体系</h4>
          <span className="text-[11.5px] text-muted-foreground">
            按名称唯一，多个簇可共用同一标签
          </span>
        </div>
        {review.labels.length === 0 ? (
          <p className="mt-1.5 text-[12px] leading-5 text-muted-foreground">
            还没有确认标签。选择一个簇，接受可用的 LLM 建议或手工命名后，标签会出现在这里。
          </p>
        ) : (
          <ul className="mt-2 grid gap-2.5 md:grid-cols-2">
            {review.labels.map((label) => (
              <li key={label.id} className="rounded-xl border border-border-subtle bg-background/50 p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Tag className="size-3.5 text-primary" />
                  <span className="text-[13px] font-semibold text-foreground">{label.name}</span>
                  <Badge tone="neutral">本运行 {labelUsage.get(label.id) ?? 0} 个簇</Badge>
                  <span className="ml-auto text-[11px] text-muted-foreground">
                    更新于 {formatDateTime(label.updatedAt)}
                  </span>
                </div>
                <p className="mt-1.5 text-[12px] leading-5 text-foreground/90">
                  {label.definition.length > 0 ? label.definition : '（未填写定义）'}
                </p>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  <ConditionList title="包含条件" items={label.includeWhen} />
                  <ConditionList title="排除条件" items={label.excludeWhen} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="border-t border-border-subtle pt-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-[13px] font-semibold text-foreground">噪声（不是标签）</h4>
            <p className="mt-0.5 text-[12px] leading-5 text-muted-foreground">
              本次运行有 {review.noise.length} 条噪声；噪声不会自动获得标签，可逐条显式归入已有标签或标为未归类。
              {noiseOverrides > 0 ? ` 已人工处理 ${noiseOverrides} 条。` : ''}
            </p>
          </div>
          <Button
            variant="outline"
            className="h-8 px-2.5 text-[12px]"
            onClick={() => onSelectCluster(-1)}
          >
            处理噪声
            <ChevronRight />
          </Button>
        </div>
      </section>
    </div>
  );
}

function NoiseReviewPanel({
  review,
  busy,
  actionError,
  onAction,
}: {
  review: RunReviewView;
  busy: string | null;
  actionError: string | null;
  onAction: (action: ReviewAction, key: string) => Promise<boolean>;
}) {
  const [note, setNote] = useState('');
  const [choiceByLine, setChoiceByLine] = useState<Record<number, string>>({});
  const labels = review.labels;
  const overriddenCount = review.noise.filter((row) => row.overridden).length;
  const assignedCount = review.noise.filter((row) => row.overridden && row.effectiveLabelId).length;
  const unclassifiedCount = overriddenCount - assignedCount;

  useEffect(() => {
    setChoiceByLine({});
    setNote('');
  }, [review.runId]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className="inline-block size-2.5 rounded-full"
            style={{ backgroundColor: clusterColor(-1) }}
            aria-hidden="true"
          />
          <h3 className="text-[14px] font-semibold text-foreground">噪声（-1）</h3>
          <Badge tone="neutral">{review.noise.length} 条</Badge>
          {overriddenCount > 0 ? (
            <Badge tone="success">
              已人工处理 {overriddenCount} 条（归类 {assignedCount} · 未归类 {unclassifiedCount}）
            </Badge>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Label htmlFor="noise-review-note" className="text-[12px] text-muted-foreground">
            复核备注（可选）
          </Label>
          <Input
            id="noise-review-note"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="原因 / 备注，会写入审计记录"
            className="h-8 w-64 max-w-full text-[12.5px]"
          />
        </div>
      </div>
      <p className="text-[12px] leading-5 text-muted-foreground">
        HDBSCAN 噪声不是标签、也不是失败。噪声不会自动获得簇标签；下面的操作是显式行级覆写，会写入审计，并且在同一个快照的后续运行里按行身份保留。
      </p>
      {actionError ? <Alert tone="danger">{actionError}</Alert> : null}
      {labels.length === 0 ? (
        <Alert tone="info">
          标签体系里还没有任何标签。请先到「概览」选择一个簇，接受建议或手工命名一个标签，再回来归类噪声。
        </Alert>
      ) : null}
      {review.noise.length === 0 ? (
        <p className="rounded-xl border border-border-subtle bg-background/50 p-4 text-[12.5px] text-muted-foreground">
          本次运行没有噪声记录。
        </p>
      ) : (
        <ul className="max-h-[560px] space-y-2 overflow-auto pr-1">
          {review.noise.map((row) => {
            const chosen =
              choiceByLine[row.lineNumber] ??
              row.effectiveLabelId ??
              labels[0]?.id ??
              '';
            const assignKey = `noise-assign:${row.lineNumber}`;
            const unclassKey = `noise-unclass:${row.lineNumber}`;
            const clearKey = `noise-clear:${row.lineNumber}`;
            return (
              <li
                key={row.lineNumber}
                className="rounded-xl border border-border-subtle bg-background/50 p-3"
              >
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[12px] font-semibold text-foreground">行 {row.lineNumber}</span>
                  <span className="text-[11px] text-muted-foreground tabular-nums">
                    成员强度 {formatProbability(row.probability)}
                  </span>
                  {row.overridden ? (
                    row.effectiveLabelId ? (
                      <Badge tone="success">已覆写：{row.effectiveLabelName ?? '未知标签'}</Badge>
                    ) : (
                      <Badge tone="warning">显式未归类</Badge>
                    )
                  ) : (
                    <Badge tone="neutral">未标注噪声</Badge>
                  )}
                </div>
                <p className="mt-1 break-words text-[12px] leading-5 text-foreground/90">{row.preview}</p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <select
                    aria-label={`行 ${row.lineNumber} 的标签`}
                    value={chosen}
                    onChange={(event) =>
                      setChoiceByLine((previous) => ({
                        ...previous,
                        [row.lineNumber]: event.target.value,
                      }))
                    }
                    disabled={labels.length === 0}
                    className="h-8 min-w-[180px] max-w-full rounded-lg border border-border bg-surface px-2 text-[12.5px] text-foreground"
                  >
                    {labels.length === 0 ? <option value="">没有可选标签</option> : null}
                    {labels.map((label) => (
                      <option key={label.id} value={label.id}>
                        {label.name}
                      </option>
                    ))}
                  </select>
                  <Button
                    variant="outline"
                    className="h-8 px-2.5 text-[12px]"
                    disabled={busy !== null || chosen === ''}
                    onClick={() =>
                      void onAction(
                        {
                          action: 'override-row',
                          lineNumber: row.lineNumber,
                          labelId: chosen,
                          note: optionalNote(note),
                        },
                        assignKey,
                      )
                    }
                  >
                    {busy === assignKey ? <Loader2 className="animate-spin" /> : <Check />}
                    归入所选标签
                  </Button>
                  <Button
                    variant="ghost"
                    className="h-8 px-2.5 text-[12px]"
                    disabled={busy !== null}
                    onClick={() =>
                      void onAction(
                        {
                          action: 'override-row',
                          lineNumber: row.lineNumber,
                          labelId: null,
                          note: optionalNote(note),
                        },
                        unclassKey,
                      )
                    }
                  >
                    {busy === unclassKey ? <Loader2 className="animate-spin" /> : <CircleDashed />}
                    标为未归类
                  </Button>
                  {row.overridden ? (
                    <Button
                      variant="ghost"
                      className="h-8 px-2.5 text-[12px]"
                      disabled={busy !== null}
                      onClick={() =>
                        void onAction(
                          {
                            action: 'clear-row-override',
                            lineNumber: row.lineNumber,
                            note: optionalNote(note),
                          },
                          clearKey,
                        )
                      }
                    >
                      {busy === clearKey ? <Loader2 className="animate-spin" /> : <X />}
                      恢复噪声默认
                    </Button>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}


function AuditTrail({ events }: { events: AuditEvent[] }) {
  return (
    <details className="rounded-[14px] border border-border bg-surface">
      <summary className="cursor-pointer select-none px-5 py-4 text-[14px] font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40">
        审计记录（本快照共 {events.length} 条）
      </summary>
      <div className="border-t border-border-subtle px-5 py-3">
        {events.length === 0 ? (
          <p className="text-[12.5px] text-muted-foreground">还没有审计记录。</p>
        ) : (
          <ul className="max-h-[420px] space-y-2 overflow-auto pr-1">
            {events.map((event) => (
              <li key={event.id} className="rounded-lg border border-border-subtle bg-background/50 px-3 py-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge tone={auditTone(event.action)}>{auditActionLabel(event.action)}</Badge>
                  <span className="text-[11px] text-muted-foreground tabular-nums">
                    {formatDateTime(event.at)}
                  </span>
                  {event.clusterId !== null ? (
                    <span className="text-[11px] text-muted-foreground">簇 {event.clusterId}</span>
                  ) : null}
                  {event.lineNumber !== null ? (
                    <span className="text-[11px] text-muted-foreground">行 {event.lineNumber}</span>
                  ) : null}
                </div>
                <p className="mt-1 text-[12px] leading-5 text-foreground/90">{event.summary}</p>
                {event.note ? (
                  <p className="mt-0.5 text-[11.5px] leading-5 text-muted-foreground">备注：{event.note}</p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>
    </details>
  );
}

/** /runs/[id] 的完整复核区：与运行详情的 selectedCluster 共享选中态。 */
export function RunReview({
  run,
  selectedCluster,
  onSelectCluster,
}: {
  run: RunDetail;
  selectedCluster: number | null;
  onSelectCluster: (clusterId: number | null) => void;
}) {
  const enabled = run.status === 'completed';
  const { data: review, error, isLoading, mutate } = useRunReview(run.id, enabled);
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    setActionError(null);
  }, [run.id, selectedCluster]);

  async function perform(action: ReviewAction, key: string): Promise<boolean> {
    setBusy(key);
    setActionError(null);
    try {
      const next = await apiApplyReviewAction(run.id, action);
      await mutate(next, { revalidate: false });
      // 标签/覆写/保护变化会影响导出摘要：复核动作成功后让运行页底部的导出卡片自动刷新。
      void revalidateExportSummary(run.id);
      return true;
    } catch (caught) {
      setActionError(caught instanceof Error ? caught.message : '操作失败，请稍后再试。');
      return false;
    } finally {
      setBusy(null);
    }
  }

  if (!enabled) return null;

  const selectedIsCluster =
    selectedCluster !== null &&
    selectedCluster >= 0 &&
    review?.clusters.some((cluster) => cluster.clusterId === selectedCluster) === true;
  const effectiveSelected =
    selectedCluster === -1 || selectedIsCluster ? selectedCluster : null;

  const acceptedClusters = review
    ? review.clusters.filter((cluster) => cluster.labelId !== null).length
    : 0;

  return (
    <section aria-labelledby="run-review-title" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 id="run-review-title" className="text-[16px] font-semibold tracking-[-0.01em] text-foreground">
            抽样与标签复核
          </h2>
          <p className="mt-1 text-[12.5px] leading-5 text-muted-foreground">
            每簇最多 10 条样本会发给可选的 LLM 作为命名参考；建议只是草稿，只有人工接受/编辑/手工命名才成为确认标签。噪声在这里单独处理。
          </p>
        </div>
        {review ? (
          <div className="flex flex-wrap items-center gap-1.5 text-[11.5px] text-muted-foreground">
            <Badge tone="outline">已确认 {acceptedClusters} / {review.clusters.length} 个簇</Badge>
            <Badge tone="outline">{review.labels.length} 个标签</Badge>
            <Badge tone="outline">审计 {review.audit.length} 条</Badge>
          </div>
        ) : null}
      </div>

      {!review && isLoading ? (
        <Card aria-hidden="true">
          <div className="space-y-3 p-5">
            <div className="h-5 w-48 animate-pulse rounded bg-border-subtle" />
            <div className="h-10 animate-pulse rounded-xl bg-background" />
            <div className="h-48 animate-pulse rounded-xl bg-background" />
          </div>
        </Card>
      ) : null}

      {!review && error ? (
        <Alert tone="danger" title="加载复核状态失败">
          {error instanceof Error ? error.message : '无法读取复核状态。'}
          <div className="mt-2">
            <Button variant="outline" onClick={() => void mutate()}>
              <RefreshCw />
              重试
            </Button>
          </div>
        </Alert>
      ) : null}

      {review ? (
        <>
          <Card>
            <CardHeader>
              <div>
                <CardTitle>标签复核工作区</CardTitle>
                <CardDescription>
                  点击簇切换；样本修改会立即持久化，LLM 建议与人工接受全部留痕。
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div role="tablist" aria-label="选择复核对象" className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  role="tab"
                  aria-selected={effectiveSelected === null}
                  onClick={() => onSelectCluster(null)}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[12px] transition-colors',
                    effectiveSelected === null
                      ? 'border-primary/40 bg-primary-soft text-primary'
                      : 'border-border-subtle bg-background/50 text-muted-foreground hover:text-foreground',
                  )}
                >
                  <Info className="size-3.5" />
                  概览
                </button>
                {run.clusters.map((cluster) => {
                  const view = review.clusters.find((item) => item.clusterId === cluster.id);
                  const label = view?.labelId
                    ? review.labels.find((item) => item.id === view.labelId)
                    : undefined;
                  const hasDraft = Boolean(view?.activeSuggestionId);
                  return (
                    <button
                      key={cluster.id}
                      type="button"
                      role="tab"
                      aria-selected={effectiveSelected === cluster.id}
                      onClick={() => onSelectCluster(cluster.id)}
                      className={cn(
                        'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[12px] transition-colors',
                        effectiveSelected === cluster.id
                          ? 'border-primary/40 bg-primary-soft text-primary'
                          : 'border-border-subtle bg-background/50 text-muted-foreground hover:text-foreground',
                      )}
                    >
                      <span
                        className="inline-block size-2 rounded-full"
                        style={{ backgroundColor: clusterColor(cluster.id) }}
                        aria-hidden="true"
                      />
                      {clusterLabel(cluster.id)}
                      {label ? (
                        <span className="max-w-[140px] truncate text-success">· {label.name}</span>
                      ) : hasDraft ? (
                        <span className="text-warning">· 草稿</span>
                      ) : (
                        <span className="text-muted-foreground">· 未复核</span>
                      )}
                    </button>
                  );
                })}
                <button
                  type="button"
                  role="tab"
                  aria-selected={effectiveSelected === -1}
                  onClick={() => onSelectCluster(-1)}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[12px] transition-colors',
                    effectiveSelected === -1
                      ? 'border-primary/40 bg-primary-soft text-primary'
                      : 'border-border-subtle bg-background/50 text-muted-foreground hover:text-foreground',
                  )}
                >
                  <span
                    className="inline-block size-2 rounded-full"
                    style={{ backgroundColor: clusterColor(-1) }}
                    aria-hidden="true"
                  />
                  噪声（{review.noise.length}）
                </button>
              </div>

              {effectiveSelected === null ? (
                <OverviewPanel
                  run={run}
                  review={review}
                  onSelectCluster={(clusterId) => onSelectCluster(clusterId)}
                />
              ) : effectiveSelected === -1 ? (
                <NoiseReviewPanel
                  review={review}
                  busy={busy}
                  actionError={actionError}
                  onAction={perform}
                />
              ) : (
                (() => {
                  const view = review.clusters.find(
                    (cluster) => cluster.clusterId === effectiveSelected,
                  );
                  if (!view) {
                    return (
                      <p className="text-[12.5px] text-muted-foreground">
                        这个簇已不在当前复核状态中，请重新选择。
                      </p>
                    );
                  }
                  return (
                    <ClusterReviewPanel
                      key={view.clusterId}
                      run={run}
                      view={view}
                      labels={review.labels}
                      subgroups={review.subgroups}
                      overrides={review.overrides}
                      llm={review.llm}
                      busy={busy}
                      actionError={actionError}
                      onAction={perform}
                    />
                  );
                })()
              )}
            </CardContent>
          </Card>
          <ProtectionPanel
            review={review}
            busy={busy}
            actionError={actionError}
            onAction={perform}
          />
          <PredictorPublishPanel runId={run.id} review={review} />
          <AuditTrail events={review.audit} />
        </>
      ) : null}
    </section>
  );
}
