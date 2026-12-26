import type { Metadata } from 'next';
import './globals.css';
import { AppShell } from './_components/app-shell';

export const metadata: Metadata = {
  title: {
    default: 'VecScope · 向量观测台',
    template: '%s · VecScope',
  },
  description: 'VecScope：本地运行的向量聚类、分类与意图研究工作台',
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
