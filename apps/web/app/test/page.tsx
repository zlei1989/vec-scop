import type { Metadata } from 'next';
import { PageHeader } from '../_components/page-header';
import { TestWorkbench } from '../_components/test-workbench';

export const metadata: Metadata = {
  title: '测试结果',
};

export default function TestPage() {
  return (
    <>
      <PageHeader
        title="测试结果"
        description="用已发布的不可变预测版本测试自由输入，查看候选标签、匹配分、证据与不确定状态，并留下人工判定。"
      />
      <TestWorkbench />
    </>
  );
}
