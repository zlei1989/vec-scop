'use client';

import { cn } from '@workbench/ui';
import {
  Boxes,
  Database,
  Download,
  FlaskConical,
  Settings2,
  ShieldCheck,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  isActive: (pathname: string) => boolean;
}

const NAV_ITEMS: NavItem[] = [
  { href: '/', label: '数据与运行', icon: Database, isActive: (pathname) => pathname === '/' },
  {
    href: '/runs',
    label: '聚类与标签',
    icon: Boxes,
    isActive: (pathname) => pathname === '/runs' || pathname.startsWith('/runs/'),
  },
  {
    href: '/test',
    label: '测试结果',
    icon: FlaskConical,
    isActive: (pathname) => pathname === '/test' || pathname.startsWith('/test/'),
  },
  {
    href: '/export',
    label: '导出与审计',
    icon: Download,
    isActive: (pathname) => pathname === '/export' || pathname.startsWith('/export/'),
  },
  {
    href: '/settings',
    label: '设置',
    icon: Settings2,
    isActive: (pathname) => pathname === '/settings' || pathname.startsWith('/settings/'),
  },
];

function BrandMark() {
  return (
    <span
      aria-hidden="true"
      className="flex size-9 shrink-0 items-center justify-center rounded-[11px] bg-primary text-primary-foreground"
    >
      <svg viewBox="0 0 24 24" className="size-5" fill="currentColor">
        <rect x="4" y="5" width="16" height="4" rx="1.5" opacity="0.45" />
        <rect x="4" y="11" width="10" height="4" rx="1.5" />
        <rect x="4" y="17" width="13" height="4" rx="1.5" opacity="0.7" />
      </svg>
    </span>
  );
}

function Brand() {
  return (
    <Link
      href="/"
      className="flex items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
    >
      <BrandMark />
      <span className="flex min-w-0 flex-col leading-tight">
        <span className="text-[17px] font-semibold tracking-[-0.02em] text-foreground">标注台</span>
        <span className="text-[11.5px] text-muted-foreground">JSONL 分类工作台</span>
      </span>
    </Link>
  );
}

function NavLinks({
  pathname,
  orientation,
}: {
  pathname: string;
  orientation: 'vertical' | 'horizontal';
}) {
  return (
    <nav aria-label="主导航">
      <ul
        className={cn(
          orientation === 'vertical'
            ? 'flex flex-col gap-1'
            : 'flex items-center gap-0.5 overflow-x-auto',
        )}
      >
        {NAV_ITEMS.map((item) => {
          const active = item.isActive(pathname);
          const Icon = item.icon;
          return (
            <li key={item.href} className={orientation === 'horizontal' ? 'shrink-0' : undefined}>
              <Link
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex items-center rounded-lg font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40',
                  orientation === 'vertical'
                    ? 'h-10 gap-2.5 px-3 text-sm'
                    : 'h-9 gap-1.5 px-2 text-[12.5px]',
                  active
                    ? 'bg-primary-soft text-primary'
                    : 'text-muted-foreground hover:bg-background hover:text-foreground',
                )}
              >
                <Icon className="size-4 shrink-0" strokeWidth={active ? 2 : 1.8} />
                <span>{item.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? '/';

  return (
    <div className="min-h-dvh lg:flex">
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-border-subtle bg-surface lg:flex">
        <div className="px-5 pb-6 pt-6">
          <Brand />
        </div>
        <div className="flex-1 px-3">
          <NavLinks pathname={pathname} orientation="vertical" />
        </div>
        <div className="m-3 rounded-xl border border-border-subtle bg-background/70 px-3.5 py-3.5">
          <div className="flex items-center gap-2 text-[13px] font-medium text-foreground">
            <ShieldCheck className="size-4 text-primary" strokeWidth={1.9} />
            仅在本机运行
          </div>
          <p className="mt-1.5 text-[12px] leading-5 text-muted-foreground">
            数据快照与 LLM 密钥保存在这台电脑，不会上传到云端工作台。
          </p>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-30 border-b border-border-subtle bg-surface lg:hidden">
          <div className="flex items-center justify-between gap-3 px-4 pb-3 pt-3">
            <Brand />
            <span className="shrink-0 rounded-full border border-border-subtle bg-background px-2.5 py-1 text-[11.5px] text-muted-foreground">
              本地运行
            </span>
          </div>
          <div className="px-2 pb-2">
            <NavLinks pathname={pathname} orientation="horizontal" />
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1200px] px-4 py-7 sm:px-6 lg:px-10 lg:py-9">
          {children}
        </main>
      </div>
    </div>
  );
}
