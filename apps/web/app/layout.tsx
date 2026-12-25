import type { Metadata } from 'next';
import './globals.css';
import { AppShell } from './_components/app-shell';

export const metadata: Metadata = {
  title: {
    default: '标注台 · JSONL 分类工作台',
    template: '%s · 标注台',
  },
  description: '本地运行的 JSONL 分类打标与测试工作台',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
