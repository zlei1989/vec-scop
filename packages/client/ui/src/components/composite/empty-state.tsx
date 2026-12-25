import type { LucideIcon } from 'lucide-react';
import * as React from 'react';
import { cn } from '../../lib/utils';

export interface EmptyStateProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'title'> {
  icon?: LucideIcon;
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
  ...props
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-background/50 px-6 py-9 text-center',
        className,
      )}
      {...props}
    >
      {Icon ? (
        <span className="mb-3 flex size-10 items-center justify-center rounded-xl border border-border bg-surface text-primary">
          <Icon className="size-[18px]" strokeWidth={1.75} />
        </span>
      ) : null}
      <p className="text-sm font-medium text-foreground">{title}</p>
      {description ? (
        <p className="mt-1 max-w-md text-pretty text-[13px] leading-5 text-muted-foreground">
          {description}
        </p>
      ) : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}
