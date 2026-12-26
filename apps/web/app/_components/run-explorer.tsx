'use client';

import {
  apiCancelRun,
  apiRetryRun,
  useRun,
  useRunStream,
} from '@vec-scope/base';
import {
  COMBINED_VECTOR_FORMULA,
  type RunDetail,
  type RunMemberPreview,
  type RunRecord,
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
  ArrowLeft,
  Ban,
  Clock,
  Loader2,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { formatDateTime, formatNumber, formatPercent } from '../_lib/format';
import {
  RUN_STATUS_LABELS,
  RUN_STATUS_TONE,
  STAGE_DESCRIPTIONS,
  STAGE_LABELS,
  STAGE_STATUS_LABELS,
  STAGE_STATUS_TONE,
  clusterColor,
  clusterLabel,
  formatDuration,
  formatProbability,
  shortRunId,
} from '../_lib/run-ui';
import { ScatterPlot } from './scatter-plot';
import { RunExportCard } from './run-export-card';
import { RunReview } from './run-review';

function Stat({ label, value, tone }: { label: string; value: string; tone?: 'warning' }) {
  return (
    <div className="min-w-0">
      <dt className="text-[12px] leading-5 text-muted-foreground">{label}</dt>
      <dd
        className={cn(
          'mt-0.5 truncate text-[20px] font-semibold leading-7 tracking-[-0.02em] tabular-nums',
          tone === 'warning' ? 'text-warning' : 'text-foreground',
        )}
      >
        {value}
      </dd>
    </div>
  );
}

function StageStrip({ run }: { run: RunDetail }) {
  return (
    <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
      {run.stages.map((stage, index) => {
        const progress = stage.status === 'completed' ? 1 : stage.progress;
        return (
          <div
            key={stage.name}
            className={cn(
              'rounded-xl border bg-background/45 p-3.5',
              stage.status === 'failed'
                ? 'border-danger/35 bg-danger-soft/35'
                : stage.status === 'running'
                  ? 'border-primary/35 bg-primary-soft/30'
                  : 'border-border-subtle',
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  <span className="tabular-nums">{index + 1}/4</span>
                  <span>·</span>
                  <span>{STAGE_STATUS_LABELS[stage.status]}</span>
                  {stage.status === 'completed' && stage.cacheHit ? (
                    <span className="rounded bg-info-soft px-1.5 py-0.5 text-[10px] font-medium text-info">
                      复用缓存
                    </span>
                  ) : null}
                </div>
                <h3 className="mt-0.5 text-[13px] font-semibold text-foreground">
                  {STAGE_LABELS[stage.name]}
                </h3>
              </div>
              <Badge tone={STAGE_STATUS_TONE[stage.status]}>
                {STAGE_STATUS_LABELS[stage.status]}
              </Badge>
            </div>
            <p className="mt-1.5 text-[11.5px] leading-4 text-muted-foreground">
              {stage.detail ?? STAGE_DESCRIPTIONS[stage.name]}
            </p>
            <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-border-subtle">
              <div
                className={cn(
                  'h-full rounded-full transition-[width] duration-500',
                  stage.status === 'failed'
                    ? 'bg-danger'
                    : stage.status === 'completed'
                      ? 'bg-success'
                      : 'bg-primary',
                )}
                style={{ width: `${Math.round(progress * 100)}%` }}
              />
            </div>
            <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-muted-foreground tabular-nums">
              <span>{stage.status === 'running' ? `${Math.round(progress * 100)}%` : ''}</span>
              <span className="flex items-center gap-1">
                {stage.durationMs !== null ? (
                  <>
                    <Clock className="size-3" />
                    {formatDuration(stage.durationMs)}
                  </>
                ) : stage.status === 'running' ? (
                  <Loader2 className="size-3 animate-spin" />
                ) : null}
              </span>
            </div>
            {stage.error ? (
              <p className="mt-2 whitespace-pre-line break-words text-[11.5px] leading-4 text-danger">
                {stage.error}
              </p>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

function MemberList({ members, emptyText }: { members: RunMemberPreview[]; emptyText: string }) {
  if (members.length === 0) {
    return <p className="text-[12px] text-muted-foreground">{emptyText}</p>;
  }
  return (
    <ul className="space-y-1.5">
      {members.map((member) => (
        <li key={member.lineNumber} className="rounded-lg border border-border-subtle bg-background/55 p-2.5">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
            <span className="font-medium text-foreground">行 {member.lineNumber}</span>
            <span>·</span>
            <span className="tabular-nums">成员强度 {formatProbability(member.probability)}</span>
          </div>
          <p className="mt-1 break-words text-[12px] leading-5 text-foreground/90">{member.preview}</p>
        </li>
      ))}
    </ul>
  );
}

function ClusterPanel({
  run,
  selectedCluster,
  onSelect,
}: {
  run: RunDetail;
  selectedCluster: number | null;
  onSelect: (clusterId: number | null) => void;
}) {
  const selected =
    selectedCluster === null ||
    selectedCluster === -1 ||
    run.clusters.some((cluster) => cluster.id === selectedCluster)
      ? selectedCluster
      : null;
  const selectedClusterData =
    selected !== null && selected >= 0
      ? run.clusters.find((cluster) => cluster.id === selected) ?? null
      : null;
  const noiseCount = run.stats.noiseCount ?? 0;
  const noiseRatio = run.stats.noiseRatio ?? 0;

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>簇与噪声</CardTitle>
          <CardDescription>点击簇或散点，查看大小、成员强度与代表成员预览。</CardDescription>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="max-h-[330px] space-y-1.5 overflow-auto pr-1">
          <button
            type="button"
            onClick={() => onSelect(null)}
            className={cn(
              'flex w-full items-center justify-between rounded-lg border px-2.5 py-1.5 text-left text-[12px] transition-colors',
              selected === null
                ? 'border-primary/40 bg-primary-soft text-primary'
                : 'border-border-subtle bg-background/50 text-muted-foreground hover:text-foreground',
            )}
          >
            <span className="font-medium">显示全部点</span>
            <span className="tabular-nums">{run.stats.recordCount} 条</span>
          </button>
          {run.clusters.map((cluster) => (
            <button
              key={cluster.id}
              type="button"
              onClick={() => onSelect(cluster.id)}
              className={cn(
                'flex w-full items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left text-[12px] transition-colors',
                selected === cluster.id
                  ? 'border-primary/40 bg-primary-soft'
                  : 'border-border-subtle bg-background/50 hover:border-primary/30',
              )}
            >
              <span
                className="inline-block size-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: clusterColor(cluster.id) }}
                aria-hidden="true"
              />
              <span className="min-w-0 flex-1 font-medium text-foreground">{clusterLabel(cluster.id)}</span>
              <span className="text-muted-foreground tabular-nums">{cluster.size} 条</span>
              <span className="w-12 text-right text-[11px] text-muted-foreground tabular-nums">
                {formatProbability(cluster.meanProbability)}
              </span>
            </button>
          ))}
          <button
            type="button"
            onClick={() => onSelect(-1)}
            className={cn(
              'flex w-full items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left text-[12px] transition-colors',
              selected === -1
                ? 'border-primary/40 bg-primary-soft'
                : 'border-border-subtle bg-background/50 hover:border-primary/30',
            )}
          >
            <span
              className="inline-block size-2.5 shrink-0 rounded-full"
              style={{ backgroundColor: clusterColor(-1) }}
              aria-hidden="true"
            />
            <span className="min-w-0 flex-1 font-medium text-foreground">噪声（-1）</span>
            <span className="text-muted-foreground tabular-nums">{noiseCount} 条</span>
            <span className="w-12 text-right text-[11px] text-muted-foreground tabular-nums">
              {formatPercent(noiseRatio)}
            </span>
          </button>
        </div>

        <div className="border-t border-border-subtle pt-3">
          {selected === null ? (
            <p className="text-[12.5px] leading-5 text-muted-foreground">
              上方列表按簇大小排序；每个簇显示大小与平均成员强度，最后一行的百分比是噪声占全部记录的比例。
              点击一个簇查看代表成员预览。噪声点不会归入任何簇，它们不是标签。
            </p>
          ) : selected === -1 ? (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-block size-2.5 rounded-full" style={{ backgroundColor: clusterColor(-1) }} />
                <h3 className="text-[13px] font-semibold text-foreground">噪声（-1）</h3>
                <Badge tone="neutral">{noiseCount} 条 · 占 {formatPercent(noiseRatio)}</Badge>
              </div>
              <p className="mt-1 text-[12px] leading-5 text-muted-foreground">
                HDBSCAN 把这些记录标为噪声：它们不属于任何候选簇，也不是标签或失败。可在下方「抽样与标签复核」中把噪声逐条归入已有标签或显式标为未归类。
              </p>
              <div className="mt-2">
                <MemberList members={run.noiseMembers} emptyText="没有噪声记录。" />
                {run.noiseMembers.length < noiseCount ? (
                  <p className="mt-1.5 text-[11.5px] text-muted-foreground">
                    仅显示前 {run.noiseMembers.length} 条噪声预览，共 {noiseCount} 条。
                  </p>
                ) : null}
              </div>
            </>
          ) : selectedClusterData ? (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="inline-block size-2.5 rounded-full"
                  style={{ backgroundColor: clusterColor(selectedClusterData.id) }}
                />
                <h3 className="text-[13px] font-semibold text-foreground">
                  {clusterLabel(selectedClusterData.id)}
                </h3>
                <Badge tone="primary">{selectedClusterData.size} 条</Badge>
                <Badge tone="neutral">平均成员强度 {formatProbability(selectedClusterData.meanProbability)}</Badge>
              </div>
              <p className="mt-1 text-[12px] leading-5 text-muted-foreground">
                代表成员按成员强度（HDBSCAN probabilities_）从高到低选取，最多 5 条；这里只是候选簇的成员预览。
              </p>
              <div className="mt-2">
                <MemberList members={selectedClusterData.representatives} emptyText="这个簇没有可显示的成员。" />
              </div>
            </>
          ) : (
            <p className="text-[12.5px] text-muted-foreground">这个簇已不在当前运行结果中，请重新选择。</p>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function ConfigDetails({ run }: { run: RunDetail }) {
  const config = run.config;
  const viewArtifacts = new Map(run.artifacts.views.map((view) => [view.viewId, view]));
  const artifacts = [
    ...run.artifacts.views.map((view) => ({ label: `视角嵌入 ${view.viewId}`, path: view.path })),
    { label: '加权合并向量', path: run.artifacts.combined?.path ?? null },
    { label: 'UMAP 聚类坐标', path: run.artifacts.reduction?.path ?? null },
    { label: 'HDBSCAN 标签/成员强度', path: run.artifacts.clustering?.path ?? null },
    { label: '2D 展示坐标', path: run.artifacts.visualization?.path ?? null },
  ].filter((item) => item.path !== null);

  return (
    <details className="rounded-[14px] border border-border bg-surface">
      <summary className="cursor-pointer select-none px-5 py-4 text-[14px] font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40">
        运行配置、权重与本地制品
      </summary>
      <div className="space-y-5 border-t border-border-subtle px-5 py-4 text-[12.5px] leading-5">
        <div className="grid gap-4 lg:grid-cols-2">
          <dl className="space-y-1">
            <div className="font-medium text-foreground">快照与模型</div>
            <div>数据快照：{run.snapshot.filename ?? run.snapshot.id}（{run.snapshot.recordCount} 条有效记录）</div>
            <div className="text-muted-foreground">
              本次参与 {run.stats.recordCount} 行
              {run.config.membership.excludedLineNumbers.length > 0
                ? `；明确排除 ${run.config.membership.excludedLineNumbers.length} 行（行 ${run.config.membership.excludedLineNumbers.join('、')}）`
                : '；明确选择包含全部有效行'}
              。排除记录仍保留在快照与导出中（inRun=false）。
            </div>
            <div className="text-muted-foreground">
              快照 ID：<code className="break-all text-foreground/80">{run.snapshot.id}</code>
            </div>
            <div className="text-muted-foreground">
              内容哈希：<code className="break-all text-foreground/80">{run.snapshot.contentDigest}</code>
            </div>
            <div>
              模型：<code>{config.model.id}</code> · {config.model.device} / {config.model.dtype} · batch{' '}
              {config.model.batchSize} · 每视角最多 {config.model.maxCharsPerView} 字符
            </div>
            {run.model ? (
              <div className="text-muted-foreground">
                模型维度 {run.model.dimension} · 最大序列 {run.model.maxSeqLength} · 权重指纹{' '}
                <code title={run.model.weightsSha256}>{run.model.weightsSha256.slice(0, 16)}…</code>
              </div>
            ) : null}
            <div>随机种子：{config.seed}</div>
          </dl>
          <dl className="space-y-1">
            <div className="font-medium text-foreground">UMAP / HDBSCAN 参数</div>
            <div>
              聚类 UMAP：n_neighbors {config.umap.nNeighbors} · min_dist {config.umap.minDist} · n_components{' '}
              {config.umap.nComponents} · metric {config.umap.metric}
            </div>
            {run.artifacts.reduction ? (
              <div className="text-muted-foreground">
                聚类有效参数：n_neighbors {run.artifacts.reduction.effective.nNeighbors} · n_components{' '}
                {run.artifacts.reduction.effective.nComponents} · init {run.artifacts.reduction.effective.init}
              </div>
            ) : null}
            <div>
              HDBSCAN：min_cluster_size {config.hdbscan.minClusterSize} · min_samples{' '}
              {config.hdbscan.minSamples ?? '自动'} · selection {config.hdbscan.clusterSelectionMethod} · epsilon{' '}
              {config.hdbscan.clusterSelectionEpsilon} · allow_single_cluster{' '}
              {config.hdbscan.allowSingleCluster ? '是' : '否'}
            </div>
            <div>
              2D 展示 UMAP：n_neighbors {config.visualization.nNeighbors} · min_dist {config.visualization.minDist} ·
              metric {config.visualization.metric}（不参与聚类）
            </div>
            <div className="text-muted-foreground">
              合并向量公式：<code className="break-all">{COMBINED_VECTOR_FORMULA}</code>
            </div>
          </dl>
        </div>

        <div>
          <div className="mb-1.5 font-medium text-foreground">文本视角与权重</div>
          <ul className="space-y-2">
            {config.views.map((view) => {
              const artifact = viewArtifacts.get(view.id);
              return (
                <li key={view.id} className="rounded-lg border border-border-subtle bg-background/50 px-3 py-2">
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <span className="font-medium text-foreground">{view.name}</span>
                    <span className="text-muted-foreground">权重 {view.weight}</span>
                    <span className="text-muted-foreground">· 字段顺序：{view.fields.join(' → ')}</span>
                  </div>
                  {artifact ? (
                    <div className="mt-0.5 text-[11.5px] text-muted-foreground">
                      {artifact.skipped
                        ? '权重为 0：不参与嵌入与合并。'
                        : `缺失 ${artifact.missingCount} · 截断 ${artifact.truncatedCount} · 向量维度 ${artifact.dimension ?? '—'} · 缓存键 ${artifact.cacheKey?.slice(0, 12) ?? '—'}…`}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </div>

        <div>
          <div className="mb-1.5 font-medium text-foreground">本地制品（data/ 下，不经过浏览器大数组）</div>
          {artifacts.length > 0 ? (
            <ul className="space-y-0.5 text-[11.5px] text-muted-foreground">
              {artifacts.map((item) => (
                <li key={item.label} className="break-all">
                  {item.label}：<code className="text-foreground/80">{item.path}</code>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[12px] text-muted-foreground">还没有生成任何阶段制品。</p>
          )}
        </div>
      </div>
    </details>
  );
}

export function RunExplorer({ id }: { id: string }) {
  const { data: run, error, isLoading, isValidating, mutate } = useRun(id);
  const [selectedCluster, setSelectedCluster] = useState<number | null>(null);
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  useRunStream(id, (next) => {
    void mutate(next, { revalidate: false });
  });

  useEffect(() => {
    setSelectedCluster(null);
  }, [run?.id]);

  async function retry() {
    setRetrying(true);
    setRetryError(null);
    try {
      const next = await apiRetryRun(id);
      await mutate(next, { revalidate: false });
    } catch (caught) {
      setRetryError(caught instanceof Error ? caught.message : '重试失败，请稍后再试。');
    } finally {
      setRetrying(false);
    }
  }

  async function cancel() {
    setCancelling(true);
    setCancelError(null);
    try {
      const next = await apiCancelRun(id);
      await mutate(next, { revalidate: false });
    } catch (caught) {
      setCancelError(caught instanceof Error ? caught.message : '取消请求失败，请稍后再试。');
    } finally {
      setCancelling(false);
    }
  }

  if (!run) {
    if (isLoading) {
      return (
        <Card aria-hidden="true">
          <div className="space-y-4 p-5">
            <div className="h-5 w-56 animate-pulse rounded bg-border-subtle" />
            <div className="h-24 animate-pulse rounded-xl bg-background" />
            <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_360px]">
              <div className="h-80 animate-pulse rounded-xl bg-background" />
              <div className="h-80 animate-pulse rounded-xl bg-background" />
            </div>
          </div>
        </Card>
      );
    }
    return (
      <div className="space-y-4">
        <Alert tone="danger" title="加载运行失败">
          {error instanceof Error ? error.message : '无法读取这次运行。'}
          <div className="mt-2 flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => void mutate()}>
              <RotateCcw />
              重试
            </Button>
            <Link href="/runs" className={buttonVariants({ variant: 'ghost' })}>
              <ArrowLeft />
              返回聚类与标签
            </Link>
          </div>
        </Alert>
      </div>
    );
  }

  const active = run.status === 'queued' || run.status === 'running';
  const cancellationRequested = active && Boolean(run.cancelRequestedAt);
  const hasExplorerData = run.points.length > 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link href="/runs" className={buttonVariants({ variant: 'ghost' })}>
          <ArrowLeft />
          返回聚类与标签
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          {active ? (
            <Button
              variant="outline"
              onClick={() => void cancel()}
              disabled={cancelling || cancellationRequested}
              title="协作式取消：当前阶段不会被强行中断，会在阶段结束后停止后续阶段"
            >
              {cancelling ? <Loader2 className="animate-spin" /> : <Ban />}
              {cancellationRequested ? '已请求取消（等待阶段边界）' : cancelling ? '正在提交取消…' : '取消运行'}
            </Button>
          ) : null}
          {active ? (
            <Button variant="ghost" onClick={() => void mutate()} disabled={isValidating}>
              <RefreshCw className={cn('size-4', isValidating && 'animate-spin')} />
              刷新状态
            </Button>
          ) : null}
          <Link href={`/runs?from=${run.id}`} className={buttonVariants({ variant: 'outline' })}>
            <SlidersHorizontal />
            调权重后新建运行
          </Link>
        </div>
      </div>

      <Card>
        <CardContent className="space-y-3 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-[16px] font-semibold tracking-[-0.01em] text-foreground">
                  运行 <span className="font-mono text-[13px] font-normal text-muted-foreground">#{shortRunId(run.id)}</span>
                </h2>
                <Badge tone={RUN_STATUS_TONE[run.status]}>{RUN_STATUS_LABELS[run.status]}</Badge>
                {active ? <Loader2 className="size-4 animate-spin text-primary" aria-label="后台运行中" /> : null}
              </div>
              <p className="mt-1 break-all font-mono text-[11.5px] text-muted-foreground" title={run.id}>
                {run.id}
              </p>
              <p className="mt-1.5 text-[12.5px] text-muted-foreground">
                快照 {run.snapshot.filename ?? run.snapshot.id} · {formatNumber(run.snapshot.recordCount)} 条记录 · 创建于{' '}
                {formatDateTime(run.createdAt)}
                {run.updatedAt !== run.createdAt ? ` · 更新于 ${formatDateTime(run.updatedAt)}` : ''}
              </p>
            </div>
            <div className="flex max-w-full flex-wrap gap-1.5">
              {run.config.views.map((view) => (
                <span
                  key={view.id}
                  className={cn(
                    'rounded-md border px-2 py-1 text-[11.5px]',
                    view.weight > 0
                      ? 'border-border-subtle bg-background text-foreground'
                      : 'border-dashed border-border text-muted-foreground line-through',
                  )}
                  title={`字段：${view.fields.join(' → ')}`}
                >
                  {view.name} × {view.weight}
                </span>
              ))}
            </div>
          </div>

          <dl className="grid grid-cols-2 gap-x-5 gap-y-3 rounded-xl border border-border-subtle bg-background/70 px-4 py-3.5 sm:grid-cols-4">
            <Stat label="参与记录" value={formatNumber(run.stats.recordCount)} />
            <Stat
              label="候选簇"
              value={run.stats.clusterCount === null ? '—' : formatNumber(run.stats.clusterCount)}
            />
            <Stat
              label="噪声（不是标签）"
              value={
                run.stats.noiseCount === null
                  ? '—'
                  : `${formatNumber(run.stats.noiseCount)} · ${formatPercent(run.stats.noiseRatio ?? 0)}`
              }
              tone={run.stats.noiseCount !== null && run.stats.noiseCount > 0 ? 'warning' : undefined}
            />
            <Stat
              label="合并向量维度"
              value={run.stats.combinedDimension === null ? '—' : formatNumber(run.stats.combinedDimension)}
            />
          </dl>
          <p className="text-[12px] leading-5 text-muted-foreground">
            模型 {run.config.model.id} · {run.config.model.device} / {run.config.model.dtype}
            {run.model ? ` · ${run.model.dimension} 维 · 最大序列 ${run.model.maxSeqLength}` : ''}
            {run.model ? ` · 权重指纹 ${run.model.weightsSha256.slice(0, 12)}…` : ''}
          </p>
        </CardContent>
      </Card>

      {run.status === 'failed' || run.status === 'cancelled' ? (
        <Alert
          tone={run.status === 'failed' ? 'danger' : 'warning'}
          title={
            run.status === 'failed'
              ? `运行在「${run.failedStage ? STAGE_LABELS[run.failedStage] : '未知'}」阶段失败`
              : '运行已取消（协作式阶段边界）'
          }
        >
          <div className="whitespace-pre-line">
            {run.status === 'failed'
              ? run.error ?? '未知错误'
              : '取消请求在当前阶段完成后的安全边界生效；正在执行的远程调用不会中途硬中断。已完成阶段与缓存保留，后续未完成阶段标记为 cancelled，不会继续执行。'}
          </div>
          <div className="mt-1.5 text-[12.5px] text-muted-foreground">
            {run.status === 'failed'
              ? '已完成阶段和本地缓存制品仍然保留。修复原因后点击重试，将从失败阶段继续，不会重复已完成的嵌入或降维。'
              : '可点击重试从取消边界继续；已完成的嵌入/降维会按缓存复用。'}
          </div>
          {retryError ? <div className="mt-2 text-[12.5px] text-danger">重试失败：{retryError}</div> : null}
          <div className="mt-2">
            <Button onClick={() => void retry()} disabled={retrying}>
              {retrying ? <Loader2 className="animate-spin" /> : <RotateCcw />}
              {retrying ? '正在重试…' : run.status === 'failed' ? '重试失败阶段' : '重试未完成阶段'}
            </Button>
          </div>
        </Alert>
      ) : null}
      {run.status === 'queued' ? (
        <Alert tone="info">运行已排队，等待前一个运行结束后会依次执行 embed → reduce → cluster → visualize 四个阶段。</Alert>
      ) : null}
      {run.status === 'running' ? (
        <Alert tone="info">
          后台正在执行。页面通过同源的 SSE 流实时接收阶段状态与进度，不需要手工刷新；也可以离开此页，稍后回来查看。
        </Alert>
      ) : null}
      {cancellationRequested ? (
        <Alert tone="warning" title="已登记取消请求，等待当前阶段的安全边界">
          当前阶段不会被强行打断；它完成或失败后不会再启动下一阶段，届时运行与剩余阶段会持久化为 cancelled。
          已完成的阶段和制品保留。
        </Alert>
      ) : null}
      {cancelError ? <Alert tone="danger">取消失败：{cancelError}</Alert> : null}
      {run.detailError ? (
        <Alert tone="danger" title="运行结果无法完整展示">
          {run.detailError}
        </Alert>
      ) : null}
      {run.status === 'completed' ? (
        <Alert tone="info">
           这里显示的是候选簇，不是最终标签；噪声（-1）不是标签，也不是失败。下方「抽样与标签复核」可重新生成/替换样本、请求 LLM 标签建议并人工接受、编辑、拒绝或手工命名，也可按种子拆分混合簇、建立受保护标签对并查看发布阻断冲突；复核完成后可在复核区底部「发布预测版本」，再到「测试结果」页验证自由输入。
          {run.stats.clusterCount === 0 ? ' 本次没有形成任何簇：全部记录都在噪声队列中，可调整参数后新建运行。' : ''}
        </Alert>
      ) : null}

      <section aria-labelledby="run-stages-title">
        <h2 id="run-stages-title" className="mb-2 text-[14px] font-semibold text-foreground">
          阶段与进度
        </h2>
        <StageStrip run={run} />
      </section>

      {run.warnings.length > 0 ? (
        <Alert tone="warning" title="提示">
          <ul className="list-disc space-y-0.5 pl-4">
            {run.warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </Alert>
      ) : null}

      {run.truncation.evaluatedRowCount > 0 ? (
        <Card>
          <CardHeader>
            <div>
              <CardTitle>逐行截断标记</CardTitle>
              <CardDescription>
                共检查 {formatNumber(run.truncation.evaluatedRowCount)} 条参与记录，其中{' '}
                {formatNumber(run.truncation.truncatedRowCount)} 条至少在一个视角被字符或 token 截断。
                这里列出具体来源行号与视角，不是只有聚合计数。
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            {run.truncation.rows.length === 0 ? (
              <p className="text-[12.5px] text-muted-foreground">
                本次运行没有字符或 token 截断的记录。
              </p>
            ) : (
              <ul className="max-h-[360px] space-y-2 overflow-auto pr-1">
                {run.truncation.rows.map((row) => (
                  <li
                    key={row.lineNumber}
                    className="rounded-lg border border-border-subtle bg-background/50 px-3 py-2 text-[12px]"
                  >
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-medium text-foreground">行 {row.lineNumber}</span>
                      {row.charTruncated ? <Badge tone="warning">字符截断</Badge> : null}
                      {row.tokenTruncated ? <Badge tone="warning">token 截断</Badge> : null}
                    </div>
                    <div className="mt-1 text-[11.5px] leading-5 text-muted-foreground">
                      {row.views
                        .filter((view) => view.charTruncated || view.tokenTruncated)
                        .map(
                          (view) =>
                            `视角「${view.viewName}」：${[
                              view.charTruncated ? '字符截断' : null,
                              view.tokenTruncated ? 'token 截断' : null,
                            ]
                              .filter(Boolean)
                              .join(' + ')}`,
                        )
                        .join('；')}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      ) : null}

      {hasExplorerData ? (
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px] xl:items-start">
          <Card className="min-w-0">
            <CardHeader>
              <div>
                <CardTitle>二维散点（仅展示）</CardTitle>
                <CardDescription>
                  点按簇着色，灰色为噪声。坐标来自独立的 2D UMAP，不参与 HDBSCAN；点击点可查看所在簇。
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              <ScatterPlot
                points={run.points}
                clusters={run.clusters}
                selectedCluster={selectedCluster}
                onSelectCluster={setSelectedCluster}
              />
              <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11.5px] text-muted-foreground">
                <span className="font-medium text-foreground">图例</span>
                {run.clusters.map((cluster) => (
                  <button
                    key={cluster.id}
                    type="button"
                    onClick={() => setSelectedCluster(cluster.id)}
                    className={cn(
                      'inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 transition-colors',
                      selectedCluster === cluster.id
                        ? 'border-primary/40 bg-primary-soft text-primary'
                        : 'border-border-subtle bg-background/60 hover:text-foreground',
                    )}
                  >
                    <span
                      className="inline-block size-2 rounded-full"
                      style={{ backgroundColor: clusterColor(cluster.id) }}
                      aria-hidden="true"
                    />
                    {clusterLabel(cluster.id)}（{cluster.size}）
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setSelectedCluster(-1)}
                  className={cn(
                    'inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 transition-colors',
                    selectedCluster === -1
                      ? 'border-primary/40 bg-primary-soft text-primary'
                      : 'border-border-subtle bg-background/60 hover:text-foreground',
                  )}
                >
                  <span
                    className="inline-block size-2 rounded-full"
                    style={{ backgroundColor: clusterColor(-1) }}
                    aria-hidden="true"
                  />
                  噪声（{run.stats.noiseCount ?? 0}）
                </button>
              </div>
            </CardContent>
          </Card>
          <div className="min-w-0">
            <ClusterPanel
              run={run}
              selectedCluster={selectedCluster}
              onSelect={setSelectedCluster}
            />
          </div>
        </div>
      ) : (
        <Card>
          <CardContent className="px-5 py-8 text-center text-[13px] leading-6 text-muted-foreground">
            {active
              ? '运行完成后，这里会显示二维散点与簇列表。'
              : run.status === 'failed'
                ? '这次运行还没有生成二维展示坐标。点击「重试失败阶段」后完成 visualize 阶段即可查看簇与散点。'
                : '这次运行没有可展示的散点数据。'}
          </CardContent>
        </Card>
      )}

      {run.status === 'completed' ? (
        <>
          <RunReview
            run={run}
            selectedCluster={selectedCluster}
            onSelectCluster={setSelectedCluster}
          />
          <RunExportCard runId={run.id} />
        </>
      ) : null}

      <ConfigDetails run={run} />
    </div>
  );
}
