import type { Metadata } from 'next';
import { PageHeader } from '../_components/page-header';
import { RunsWorkbench } from '../_components/runs-workbench';

export const metadata: Metadata = {
  title: '聚类与标签',
};

export default async function RunsPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string | string[] }>;
}) {
  const params = await searchParams;
  const rawFrom = params.from;
  const fromRunId = (Array.isArray(rawFrom) ? rawFrom[0] : rawFrom) ?? null;
  return (
    <>
      <PageHeader
        title="聚类与标签"
        description="配置文本视角与权重，启动真实的本地 Qwen3-Embedding-0.6B → UMAP → HDBSCAN 运行。每次运行都是不可变版本；这里的簇只是候选，噪声不是标签。"
      />
      <RunsWorkbench fromRunId={fromRunId} />
    </>
  );
}
