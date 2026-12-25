import { CircleAlert, CircleCheck, Info, TriangleAlert, type LucideIcon } from 'lucide-react';
import * as React from 'react';
import { cn } from '../../lib/utils';

export type AlertTone = 'info' | 'success' | 'warning' | 'danger';

const toneStyles: Record<AlertTone, { box: string; title: string; icon: LucideIcon }> = {
  info: { box: 'border-info/20 bg-info-soft', title: 'text-info', icon: Info },
  success: { box: 'border-success/20 bg-success-soft', title: 'text-success', icon: CircleCheck },
  warning: {
    box: 'border-warning/20 bg-warning-soft',
    title: 'text-warning',
    icon: TriangleAlert,
  },
  danger: { box: 'border-danger/20 bg-danger-soft', title: 'text-danger', icon: CircleAlert },
};

export interface AlertProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'title'> {
  tone?: AlertTone;
  title?: React.ReactNode;
}

export function Alert({ tone = 'info', title, children, className, ...props }: AlertProps) {
  const style = toneStyles[tone];
  const Icon = style.icon;
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className={cn('flex gap-2.5 rounded-xl border px-4 py-3 text-[13px]', style.box, className)}
      {...props}
    >
      <Icon className={cn('mt-0.5 size-4 shrink-0', style.title)} strokeWidth={2} />
      <div className="min-w-0 flex-1 break-words">
        {title ? <div className={cn('font-semibold', style.title)}>{title}</div> : null}
        {children ? (
          <div className={cn('text-foreground/90', title && 'mt-0.5 leading-5')}>{children}</div>
        ) : null}
      </div>
    </div>
  );
}
