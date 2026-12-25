import { buttonVariants, Card, CardContent, EmptyState } from '@workbench/ui';
import { ArrowRight, Boxes } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHeader } from '../_components/page-header';

export const metadata: Metadata = {
  title: '聚类与标签',
};

export default function RunsPage() {
  return (
    <>
      <PageHeader
        title="聚类与标签"
        description="配置文本视角与权重，运行本地聚类，并在每个簇上完成抽样与标签复核。"
      />
      <Card>
        <CardContent className="p-5 sm:p-7">
          <EmptyState
            icon={Boxes}
            title="聚类运行将在这里展开"
            description="当前先完成数据导入与检查。下一步会接入本地 Qwen 嵌入、UMAP 与 HDBSCAN，并展示每个簇的成员与标签草稿。"
            action={
              <Link href="/" className={buttonVariants({ variant: 'outline' })}>
                去导入数据
                <ArrowRight />
              </Link>
            }
            className="border-0 bg-transparent px-4 py-8"
          />
        </CardContent>
      </Card>
    </>
  );
}
