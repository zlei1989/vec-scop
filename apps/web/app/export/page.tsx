import type { Metadata } from 'next';
import { PageHeader } from '../_components/page-header';
import { ExportWorkbench } from '../_components/export-workbench';

export const metadata: Metadata = {
  title: '导出与审计',
};

export default async function ExportPage({
  searchParams,
}: {
  searchParams: Promise<{ run?: string | string[] }>;
}) {
  const params = await searchParams;
  const rawRun = params.run;
  const initialRunId = (Array.isArray(rawRun) ? rawRun[0] : rawRun) ?? null;
  return (
    <>
      <PageHeader
        title="导出与审计"
        description="下载标注 JSONL（原字段保留 + 独立 __labeling 命名空间），查看摘要与预览、统一审计记录和独立待复核纠错池。"
      />
      <ExportWorkbench initialRunId={initialRunId} />
    </>
  );
}
