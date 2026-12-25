import type { Metadata } from 'next';
import { ImportWorkbench } from './_components/import-workbench';
import { PageHeader } from './_components/page-header';

export const metadata: Metadata = {
  title: '数据与运行',
};

export default function HomePage() {
  return (
    <>
      <PageHeader
        title="数据与运行"
        description="导入 JSONL 并确认数据质量。每次导入都会生成新的不可变快照，供后续聚类、复核与测试追溯。"
      />
      <ImportWorkbench />
    </>
  );
}
