'use client';

import { runExportDownloadUrl, useRunExportSummary } from '@workbench/base';
import {
  EXPORT_LABEL_STATUSES,
  EXPORT_LABEL_STATUS_LABELS,
  type ExportLabelStatus,
} from '@workbench/contracts';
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
} from '@workbench/ui';
import { Download, FileJson, RefreshCw } from 'lucide-react';
import Link from 'next/link';
import { formatFileSize, formatNumber } from '../_lib/format';
import type { UiBadgeTone } from '../_lib/run-ui';

export const EXPORT_STATUS_TONE: Record<ExportLabelStatus, UiBadgeTone> = {
  confirmed: 'success',
  'suggestion-only': 'warning',
  unlabeled: 'neutral',
  noise: 'neutral',
};

/** 运行详情页底部的「导出标注 JSONL」：摘要 + 下载 + 去导出/审计页。 */
export function RunExportCard({ runId }: { runId: string }) {
  const { data, error, isLoading, isValidating, mutate } = useRunExportSummary(runId);

  return (
    <Card id="run-export">
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle>导出标注 JSONL</CardTitle>
            <CardDescription>
              每行一条来源记录：原顶层字段原样保留，附加独立 <code>__labeling</code>{' '}
              命名空间（最终标签或 null、人工确认/仅建议/未标注/噪声、簇/子组、来源行号、快照与运行版本）。
            </CardDescription>
          </div>
          <Button variant="ghost" onClick={() => void mutate()} disabled={isValidating}>
            <RefreshCw className={cn('size-4', isValidating && 'animate-spin')} />
            刷新摘要
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {isLoading && !data ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5" aria-hidden="true">
            {[0, 1, 2, 3, 4].map((index) => (
              <div key={index} className="h-14 animate-pulse rounded-xl bg-border-subtle/70" />
            ))}
          </div>
        ) : null}
        {error ? (
          <Alert tone="danger" title="导出摘要加载失败">
            {error instanceof Error ? error.message : '无法读取导出摘要。'}
          </Alert>
        ) : null}
        {data ? (
          <>
            <dl className="grid grid-cols-2 gap-3 rounded-xl border border-border-subtle bg-background/70 p-4 sm:grid-cols-5">
              <div>
                <dt className="text-[11.5px] text-muted-foreground">来源记录（全部有效）</dt>
                <dd className="mt-0.5 text-[18px] font-semibold tabular-nums text-foreground">
                  {formatNumber(data.summary.recordCount)}
                </dd>
              </div>
              {EXPORT_LABEL_STATUSES.map((status) => (
                <div key={status}>
                  <dt className="text-[11.5px] text-muted-foreground">
                    {EXPORT_LABEL_STATUS_LABELS[status]}
                  </dt>
                  <dd className="mt-0.5 text-[18px] font-semibold tabular-nums text-foreground">
                    {formatNumber(
                      status === 'confirmed'
                        ? data.summary.statusCounts.confirmed
                        : status === 'suggestion-only'
                          ? data.summary.statusCounts.suggestionOnly
                          : status === 'unlabeled'
                            ? data.summary.statusCounts.unlabeled
                            : data.summary.statusCounts.noise,
                    )}
                  </dd>
                </div>
              ))}
            </dl>

            {data.summary.labels.length > 0 ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[12px] text-muted-foreground">已确认标签计数</span>
                {data.summary.labels.map((label) => (
                  <Badge key={label.labelId} tone="success">
                    {label.labelName} · {label.count}
                  </Badge>
                ))}
              </div>
            ) : (
              <p className="text-[12.5px] text-muted-foreground">
                还没有人工确认的标签：导出仍然可用，未确认的行会以「未标注 / 仅建议 / 噪声」状态出现，不会填默认标签。
              </p>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <a
                id="run-export-download"
                href={runExportDownloadUrl(runId)}
                download={`labels-${runId}.jsonl`}
                className={buttonVariants({ variant: 'default' })}
              >
                <Download />
                下载标注 JSONL（{formatFileSize(data.summary.jsonlBytes)}）
              </a>
              <Link
                href={`/export?run=${encodeURIComponent(runId)}`}
                className={buttonVariants({ variant: 'outline' })}
              >
                <FileJson />
                查看预览、审计与纠错池
              </Link>
            </div>

            <p className="break-all font-mono text-[11px] leading-5 text-muted-foreground">
              namespace {data.summary.namespace} · runRevision {data.summary.runRevision} · SHA-256{' '}
              {data.summary.jsonlSha256}
            </p>
            <p className="text-[12px] leading-5 text-muted-foreground">
              未标注 / 噪声不会丢行也不会有默认标签；测试记录与纠错池保存在独立文件里，不混入正式标注导出。若来源记录本身已有顶层{' '}
              <code>__labeling</code> 字段，导出会拒绝并指出行号（不会覆盖原字段；见导出页说明）。
            </p>
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}
