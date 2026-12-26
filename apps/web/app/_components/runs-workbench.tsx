'use client';

import { useRun, useRuns, useSnapshot, useSnapshots } from '@vec-scope/base';
import type { RunDetail } from '@vec-scope/contracts';
import { Alert, Button, Card, EmptyState, buttonVariants } from '@vec-scope/ui';
import { Database, RotateCcw } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { formatNumber } from '../_lib/format';
import { shortRunId } from '../_lib/run-ui';
import { MlHealthBanner } from './ml-health-banner';
import { RunForm, createDefaultForm, createFormFromRun, type RunFormState } from './run-form';
import { RunsList } from './runs-list';

function FormSkeleton() {
  return (
    <Card aria-hidden="true">
      <div className="space-y-3 border-b border-border-subtle px-5 py-4">
        <div className="h-4 w-40 animate-pulse rounded bg-border-subtle" />
        <div className="h-3 w-72 max-w-full animate-pulse rounded bg-border-subtle" />
      </div>
      <div className="space-y-4 p-5">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[0, 1, 2, 3].map((item) => (
            <div key={item} className="h-16 animate-pulse rounded-lg bg-background" />
          ))}
        </div>
        <div className="h-40 animate-pulse rounded-xl bg-background" />
        <div className="h-56 animate-pulse rounded-xl bg-background" />
      </div>
    </Card>
  );
}

export function RunsWorkbench({ fromRunId }: { fromRunId: string | null }) {
  const router = useRouter();
  const snapshotsQuery = useSnapshots();
  const runsQuery = useRuns();
  const fromRunQuery = useRun(fromRunId);
  const [selectedSnapshotId, setSelectedSnapshotId] = useState<string | null>(null);
  const snapshotQuery = useSnapshot(selectedSnapshotId);
  const [form, setForm] = useState<RunFormState | null>(null);
  const [prefillNote, setPrefillNote] = useState<string | null>(null);
  const [fromError, setFromError] = useState<string | null>(null);
  const appliedFromRef = useRef<string | null>(null);

  const snapshots = snapshotsQuery.data;
  const snapshot = snapshotQuery.data;

  useEffect(() => {
    if (fromRunId) return;
    if (selectedSnapshotId === null && snapshots && snapshots.length > 0) {
      setSelectedSnapshotId(snapshots[0]!.id);
    }
  }, [fromRunId, selectedSnapshotId, snapshots]);

  useEffect(() => {
    if (!fromRunId) {
      setFromError(null);
      return;
    }
    if (fromRunQuery.error) {
      setFromError(
        fromRunQuery.error instanceof Error
          ? fromRunQuery.error.message
          : '无法加载要复制的运行配置。',
      );
      return;
    }
    const data = fromRunQuery.data;
    if (data && appliedFromRef.current !== fromRunId) {
      appliedFromRef.current = fromRunId;
      setFromError(null);
      setSelectedSnapshotId(data.snapshot.id);
      setForm(createFormFromRun(data));
      setPrefillNote(
        `已载入运行 ${shortRunId(data.id)} 的配置。提交会创建新的运行版本，不会覆盖旧运行或它的结果。`,
      );
    }
  }, [fromRunId, fromRunQuery.data, fromRunQuery.error]);

  // 从无效的 ?from= 进入时仍回退到默认快照表单
  useEffect(() => {
    if (!fromRunId || !fromRunQuery.error) return;
    if (form === null && selectedSnapshotId === null && snapshots && snapshots.length > 0) {
      setSelectedSnapshotId(snapshots[0]!.id);
    }
  }, [fromRunId, fromRunQuery.error, form, selectedSnapshotId, snapshots]);

  // 快照加载完成后初始化默认表单；从 ?from= 预填的表单不会被覆盖。
  useEffect(() => {
    if (!snapshot) return;
    if (form && form.snapshotId === snapshot.id) return;
    setForm(createDefaultForm(snapshot));
    setPrefillNote(null);
  }, [snapshot, form]);

  function handleSelectSnapshot(snapshotId: string) {
    if (snapshotId === form?.snapshotId) return;
    setSelectedSnapshotId(snapshotId);
    setForm(null);
    setPrefillNote(null);
  }

  function handleCreated(run: RunDetail) {
    void runsQuery.mutate();
    router.push(`/runs/${run.id}`);
  }

  const snapshotCount = snapshots?.length ?? 0;
  const noSnapshots = snapshots !== undefined && snapshotCount === 0;

  return (
    <div className="space-y-5">
      <MlHealthBanner showHealthy />
      {fromError ? (
        <Alert tone="warning" title="无法载入要复制的运行配置">
          {fromError} 仍可在下方使用默认配置创建新运行。
        </Alert>
      ) : null}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px] xl:items-start">
        <div className="min-w-0 space-y-5">
          {snapshotsQuery.error && !snapshots ? (
            <Card>
              <div className="p-5">
                <Alert tone="danger" title="加载数据快照失败">
                  {snapshotsQuery.error instanceof Error
                    ? snapshotsQuery.error.message
                    : '请稍后重试。'}
                  <div className="mt-2">
                    <Button variant="outline" onClick={() => void snapshotsQuery.mutate()}>
                      <RotateCcw />
                      重试
                    </Button>
                  </div>
                </Alert>
              </div>
            </Card>
          ) : snapshotsQuery.isLoading && !snapshots ? (
            <FormSkeleton />
          ) : noSnapshots ? (
            <Card>
              <div className="p-5 sm:p-7">
                <EmptyState
                  icon={Database}
                  title="先导入一份 JSONL 数据快照"
                  description="聚类运行基于不可变的数据快照。导入后回到这里配置文本视角与权重，即可启动本地 Qwen → UMAP → HDBSCAN。"
                  action={
                    <Link href="/" className={buttonVariants({ variant: 'outline' })}>
                      去导入数据
                    </Link>
                  }
                  className="border-0 bg-transparent px-4 py-8"
                />
              </div>
            </Card>
          ) : snapshotQuery.error ? (
            <Card>
              <div className="p-5">
                <Alert tone="danger" title="加载快照详情失败">
                  {snapshotQuery.error instanceof Error
                    ? snapshotQuery.error.message
                    : '请稍后重试。'}
                  <div className="mt-2">
                    <Button variant="outline" onClick={() => void snapshotQuery.mutate()}>
                      <RotateCcw />
                      重试
                    </Button>
                  </div>
                </Alert>
              </div>
            </Card>
          ) : !snapshot || !form || form.snapshotId !== snapshot.id ? (
            <FormSkeleton />
          ) : (
            <RunForm
              snapshot={snapshot}
              snapshots={snapshots ?? []}
              form={form}
              onChange={setForm}
              onSelectSnapshot={handleSelectSnapshot}
              onCreated={handleCreated}
              prefillNote={prefillNote}
            />
          )}

          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-muted-foreground">
            <span>
              当前共 {formatNumber(snapshotCount)} 份快照 · {formatNumber(runsQuery.data?.length ?? 0)} 次运行
            </span>
            <span>·</span>
            <span>所有数据、向量与运行记录只保存在本机 data/ 目录。</span>
          </div>
        </div>

        <aside className="min-w-0 xl:sticky xl:top-6">
          <RunsList
            runs={runsQuery.data}
            isLoading={runsQuery.isLoading}
            error={runsQuery.error}
            onRetry={() => void runsQuery.mutate()}
          />
        </aside>
      </div>
    </div>
  );
}
