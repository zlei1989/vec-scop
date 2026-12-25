'use client';

import type { SnapshotSummary } from '@workbench/contracts';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  cn,
} from '@workbench/ui';
import { Check, FileText, History, RotateCcw } from 'lucide-react';
import { formatDateTime } from '../_lib/format';

function ListSkeleton() {
  return (
    <div className="space-y-2" aria-hidden="true">
      {[0, 1, 2].map((index) => (
        <div key={index} className="rounded-xl border border-border-subtle bg-background/60 px-3 py-3">
          <div className="h-4 w-2/3 animate-pulse rounded bg-border-subtle" />
          <div className="mt-2.5 h-3 w-1/2 animate-pulse rounded bg-border-subtle" />
          <div className="mt-2 h-3 w-1/3 animate-pulse rounded bg-border-subtle" />
        </div>
      ))}
    </div>
  );
}

export function SnapshotList({
  snapshots,
  selectedId,
  onSelect,
  isLoading,
  error,
  onRetry,
}: {
  snapshots: SnapshotSummary[] | undefined;
  selectedId: string | null;
  onSelect: (id: string) => void;
  isLoading: boolean;
  error: unknown;
  onRetry: () => void;
}) {
  const items = snapshots ?? [];

  return (
    <Card>
      <CardHeader className="items-center">
        <div>
          <CardTitle>快照</CardTitle>
          <CardDescription>每次导入都保留一个版本</CardDescription>
        </div>
        {items.length > 0 ? (
          <Badge tone="neutral" className="tabular-nums">
            {items.length} 份
          </Badge>
        ) : null}
      </CardHeader>
      <CardContent className="p-2.5 xl:max-h-[calc(100dvh-11rem)] xl:overflow-y-auto">
        {error ? (
          <Alert tone="danger" title="读取快照列表失败">
            {error instanceof Error ? error.message : '请稍后重试。'}
            <div className="mt-2">
              <Button variant="outline" onClick={onRetry}>
                <RotateCcw />
                重试
              </Button>
            </div>
          </Alert>
        ) : isLoading && items.length === 0 ? (
          <ListSkeleton />
        ) : items.length === 0 ? (
          <EmptyState
            icon={History}
            title="还没有快照"
            description="导入 JSONL 后，这里会列出每一次导入的版本。"
            className="border-0 bg-transparent px-3 py-8"
          />
        ) : (
          <ul className="space-y-1">
            {items.map((item) => {
              const active = item.id === selectedId;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    aria-pressed={active}
                    onClick={() => onSelect(item.id)}
                    className={cn(
                      'w-full rounded-xl border px-3 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40',
                      active
                        ? 'border-primary/35 bg-primary-soft'
                        : 'border-transparent hover:border-border hover:bg-background/70',
                    )}
                  >
                    <span className="flex items-start gap-2">
                      <FileText
                        className={cn(
                          'mt-0.5 size-3.5 shrink-0',
                          active ? 'text-primary' : 'text-muted-foreground',
                        )}
                        strokeWidth={1.9}
                      />
                      <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-foreground">
                        {item.filename ?? '粘贴的文本'}
                      </span>
                      {active ? (
                        <Check className="mt-0.5 size-3.5 shrink-0 text-primary" strokeWidth={2.2} />
                      ) : null}
                    </span>
                    <span className="mt-1.5 block pl-[22px] text-[12px] leading-5 tabular-nums text-muted-foreground">
                      <time dateTime={item.createdAt} suppressHydrationWarning>
                        {formatDateTime(item.createdAt)}
                      </time>
                    </span>
                    <span className="mt-2 flex flex-wrap items-center gap-1.5 pl-[22px] text-[12px] leading-5 text-muted-foreground">
                      <span className="tabular-nums">
                        有效 {item.stats.validRecords}/{item.stats.totalLines}
                      </span>
                      {item.stats.invalidLines > 0 ? (
                        <Badge tone="warning">无效 {item.stats.invalidLines}</Badge>
                      ) : null}
                      {item.stats.duplicateBusinessIdGroups > 0 ? (
                        <Badge tone="warning">
                          重复 ID {item.stats.duplicateBusinessIdGroups}
                        </Badge>
                      ) : null}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
