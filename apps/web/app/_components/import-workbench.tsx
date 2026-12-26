'use client';

import { useSnapshot, useSnapshots } from '@vec-scope/base';
import type { Snapshot } from '@vec-scope/contracts';
import {
  Alert,
  Button,
  Card,
  CardContent,
  CardHeader,
  EmptyState,
} from '@vec-scope/ui';
import { ListChecks, RotateCcw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ImportCard } from './import-card';
import { SnapshotDetail } from './snapshot-detail';
import { SnapshotList } from './snapshot-list';

function DetailSkeleton() {
  return (
    <Card aria-hidden="true">
      <CardHeader>
        <div className="w-full space-y-2">
          <div className="h-4 w-44 animate-pulse rounded bg-border-subtle" />
          <div className="h-3 w-64 max-w-full animate-pulse rounded bg-border-subtle" />
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 gap-4 rounded-xl border border-border-subtle bg-background/70 p-4 sm:grid-cols-3 lg:grid-cols-5">
          {[0, 1, 2, 3, 4].map((index) => (
            <div key={index} className="h-10 animate-pulse rounded-lg bg-border-subtle/70" />
          ))}
        </div>
        <div className="h-9 w-full animate-pulse rounded-lg bg-background" />
        <div className="h-28 w-full animate-pulse rounded-xl bg-background" />
      </CardContent>
    </Card>
  );
}

export function ImportWorkbench() {
  const {
    data: snapshots,
    error: listError,
    isLoading: listLoading,
    mutate: mutateList,
  } = useSnapshots();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [importedSnapshot, setImportedSnapshot] = useState<Snapshot | null>(null);

  useEffect(() => {
    if (selectedId === null && snapshots && snapshots.length > 0) {
      setSelectedId(snapshots[0]!.id);
    }
  }, [selectedId, snapshots]);

  const detail = useSnapshot(
    selectedId,
    importedSnapshot?.id === selectedId ? importedSnapshot : undefined,
  );
  const snapshot = detail.data;

  function handleImported(next: Snapshot) {
    setImportedSnapshot(next);
    setSelectedId(next.id);
    void mutateList();
  }

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_300px] xl:items-start">
      <div className="min-w-0 space-y-5">
        <ImportCard onImported={handleImported} />

        {selectedId ? (
          snapshot ? (
            <SnapshotDetail
              key={snapshot.id}
              snapshot={snapshot}
              justImported={snapshot.id === importedSnapshot?.id}
            />
          ) : detail.error ? (
            <Card>
              <CardContent>
                <Alert tone="danger" title="加载快照失败">
                  {detail.error instanceof Error ? detail.error.message : '请稍后重试。'}
                  <div className="mt-2">
                    <Button variant="outline" onClick={() => void detail.mutate()}>
                      <RotateCcw />
                      重试
                    </Button>
                  </div>
                </Alert>
              </CardContent>
            </Card>
          ) : (
            <DetailSkeleton />
          )
        ) : listLoading ? (
          <DetailSkeleton />
        ) : (
          <EmptyState
            icon={ListChecks}
            title="导入后在这里查看校验报告"
            description="总行数、无效行、重复业务 ID、字段填充率与行预览都会随快照一起保存。"
          />
        )}
      </div>

      <aside className="min-w-0 xl:sticky xl:top-6">
        <SnapshotList
          snapshots={snapshots}
          selectedId={selectedId}
          onSelect={setSelectedId}
          isLoading={listLoading}
          error={listError}
          onRetry={() => void mutateList()}
        />
      </aside>
    </div>
  );
}
