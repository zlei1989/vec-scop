import type { Metadata } from 'next';
import { PageHeader } from '../../_components/page-header';
import { RunExplorer } from '../../_components/run-explorer';

export const metadata: Metadata = {
  title: '运行详情',
};

export default async function RunDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <>
      <PageHeader
        title="运行详情"
        description="查看一次聚类运行的阶段进度、配置与簇探索。簇只是候选分组；噪声不是标签。"
      />
      <RunExplorer id={id} />
    </>
  );
}
