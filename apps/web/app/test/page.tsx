import { buttonVariants, Card, CardContent, EmptyState } from '@workbench/ui';
import { ArrowRight, FlaskConical } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHeader } from '../_components/page-header';

export const metadata: Metadata = {
  title: '测试结果',
};

export default function TestPage() {
  return (
    <>
      <PageHeader
        title="测试结果"
        description="用已发布的预测版本测试自由输入，查看候选标签、匹配依据与不确定状态。"
      />
      <Card>
        <CardContent className="p-5 sm:p-7">
          <EmptyState
            icon={FlaskConical}
            title="还没有可测试的预测版本"
            description="完成聚类、人工复核并发布预测版本后，可以在这里输入自由文本并查看分类结果、相近参考样本与人工判定记录。"
            action={
              <Link href="/runs" className={buttonVariants({ variant: 'outline' })}>
                查看聚类与标签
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
