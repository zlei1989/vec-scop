'use client';

import type { RunRecord } from '@workbench/contracts';
import { Alert, Badge, Card, CardContent, CardHeader, CardTitle, cn } from '@workbench/ui';
import { ArrowRight, Boxes, RotateCcw } from 'lucide-react';
import Link from 'next/link';
import { formatDateTime, formatPercent } from '../_lib/format';
import {
  RUN_STATUS_LABELS,
  RUN_STATUS_TONE,
  STAGE_LABELS,
  STAGE_STATUS_TONE,
  shortRunId,
} from '../_lib/run-ui';

export function RunsList({
  runs,
  isLoading,
  error,
  onRetry,
  activeRunId,
}: {
  runs: RunRecord[] | undefined;
  isLoading: boolean;
  error: unknown;
  onRetry: () => void;
  activeRunId?: string | null;
}) {
  return (
    <Card>
      <CardHeader className="items-center">
        <div>
          <CardTitle>运行历史</CardTitle>
          <p className="mt-0.5 text-[12.5px] text-muted-foreground">
            每次创建都是新的不可变运行；旧运行的结果不会被覆盖。
          </p>
        </div>
        <span className="text-[12px] text-muted-foreground tabular-nums">{runs?.length ?? 0} 次</span>
      </CardHeader>
      <CardContent className="space-y-2.5">
        {error ? (
          <Alert tone="danger" title="加载运行列表失败">
            {error instanceof Error ? error.message : '请稍后重试。'}
            <div className="mt-2">
              <button
                type="button"
                className="inline-flex items-center gap-1 rounded-md border border-border bg-surface px-2 py-1 text-[12px] font-medium"
                onClick={onRetry}
              >
                <RotateCcw className="size-3.5" />
                重试
              </button>
            </div>
          </Alert>
        ) : isLoading && !runs ? (
          <div className="space-y-2" aria-hidden="true">
            {[0, 1, 2].map((item) => (
              <div key={item} className="h-24 animate-pulse rounded-xl bg-background" />
            ))}
          </div>
        ) : runs && runs.length > 0 ? (
          runs.map((run) => (
            <Link
              key={run.id}
              href={`/runs/${run.id}`}
              className={cn(
                'block rounded-xl border bg-background/45 p-3.5 transition-colors hover:border-primary/40 hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40',
                run.id === activeRunId ? 'border-primary/45 bg-primary-soft/40' : 'border-border-subtle',
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-mono text-[12px] text-foreground" title={run.id}>
                  {shortRunId(run.id)}
                </span>
                <Badge tone={RUN_STATUS_TONE[run.status]}>{RUN_STATUS_LABELS[run.status]}</Badge>
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-muted-foreground">
                <span>{run.snapshot.filename ?? run.snapshot.id}</span>
                <span>·</span>
                <span className="tabular-nums">{run.snapshot.recordCount} 条</span>
                <span>·</span>
                <span>{formatDateTime(run.createdAt)}</span>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {run.config.views.map((view) => (
                  <span
                    key={view.id}
                    className={cn(
                      'rounded-md border px-1.5 py-0.5 text-[11px]',
                      view.weight > 0
                        ? 'border-border-subtle bg-surface text-foreground'
                        : 'border-dashed border-border text-muted-foreground line-through',
                    )}
                    title={`${view.name}：字段 ${view.fields.join(' → ')}；权重 ${view.weight}`}
                  >
                    {view.name} × {view.weight}
                  </span>
                ))}
              </div>
              <div className="mt-2 grid grid-cols-4 gap-1">
                {run.stages.map((stage) => (
                  <div key={stage.name} className="min-w-0">
                    <div className="flex items-center gap-1 text-[10.5px] text-muted-foreground">
                      <span
                        className={cn(
                          'inline-block size-1.5 shrink-0 rounded-full',
                          stage.status === 'completed'
                            ? 'bg-success'
                            : stage.status === 'failed'
                              ? 'bg-danger'
                              : stage.status === 'running'
                                ? 'bg-primary'
                                : 'bg-border',
                        )}
                        aria-hidden="true"
                      />
                      <span className="truncate">{STAGE_LABELS[stage.name]}</span>
                    </div>
                    <div className="mt-1 h-1 overflow-hidden rounded-full bg-border-subtle">
                      <div
                        className={cn(
                          'h-full rounded-full',
                          stage.status === 'failed'
                            ? 'bg-danger'
                            : stage.status === 'completed'
                              ? 'bg-success'
                              : 'bg-primary',
                        )}
                        style={{
                          width: `${Math.round(
                            (stage.status === 'completed' ? 1 : stage.progress) * 100,
                          )}%`,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
              {run.stats.clusterCount !== null && run.stats.noiseCount !== null ? (
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11.5px] text-muted-foreground tabular-nums">
                  <span className="font-medium text-foreground">{run.stats.clusterCount} 个候选簇</span>
                  <span>
                    噪声 {run.stats.noiseCount}（
                    {formatPercent(run.stats.noiseRatio ?? 0)}）
                  </span>
                </div>
              ) : null}
              {run.status === 'failed' && run.error ? (
                <p className="mt-2 line-clamp-2 text-[11.5px] text-danger">{run.error}</p>
              ) : null}
              <div className="mt-2 flex items-center justify-end gap-1 text-[11.5px] font-medium text-primary">
                查看阶段与簇
                <ArrowRight className="size-3.5" />
              </div>
            </Link>
          ))
        ) : (
          <div className="rounded-xl border border-dashed border-border bg-background/40 px-4 py-6 text-center">
            <Boxes className="mx-auto size-6 text-muted-foreground" strokeWidth={1.6} />
            <p className="mt-2 text-[13px] font-medium text-foreground">还没有聚类运行</p>
            <p className="mt-1 text-[12px] leading-5 text-muted-foreground">
              在左侧表单配置文本视角与权重，启动后这里会出现可回看的运行记录。
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
