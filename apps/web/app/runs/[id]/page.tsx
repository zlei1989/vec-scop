import { buttonVariants, Card, CardContent, EmptyState } from '@workbench/ui';
import { ArrowLeft, Boxes } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHeader } from '../../_components/page-header';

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
        description="查看一次聚类运行的阶段、簇成员与复核结果。"
      />
      <Card>
        <CardContent className="p-5 sm:p-7">
          <EmptyState
            icon={Boxes}
            title="运行详情将在聚类功能接入后开放"
            description={
              <>
                运行编号：<code className="break-all font-mono text-[12px] text-foreground">{id}</code>
                。目前这里只有占位内容，尚无可展示的运行记录。
              </>
            }
            action={
              <Link href="/runs" className={buttonVariants({ variant: 'outline' })}>
                <ArrowLeft />
                返回聚类与标签
              </Link>
            }
            className="border-0 bg-transparent px-4 py-8"
          />
        </CardContent>
      </Card>
    </>
  );
}
