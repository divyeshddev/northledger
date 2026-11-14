import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { AlertTriangle, Info, XCircle } from 'lucide-react';
import { cn } from '@/lib/utils';

const alertVariants = cva('flex gap-3 rounded-md border px-4 py-3 text-sm', {
  variants: {
    tone: {
      info: 'border-border bg-info-soft text-info-soft-foreground',
      warning: 'border-border bg-warning-soft text-warning-soft-foreground',
      negative: 'border-border bg-negative-soft text-negative-soft-foreground',
    },
  },
  defaultVariants: { tone: 'info' },
});
const icons = { info: Info, warning: AlertTriangle, negative: XCircle };

interface AlertProps extends VariantProps<typeof alertVariants> {
  children: React.ReactNode;
  className?: string;
  /** Use "alert" only for errors that need immediate attention; "status" for polite updates. */
  role?: 'alert' | 'status';
}

export function Alert({ tone = 'info', children, className, role }: AlertProps) {
  const Icon = icons[tone ?? 'info'];
  return (
    <div role={role} className={cn(alertVariants({ tone }), className)}>
      <Icon aria-hidden className="mt-0.5 size-4 shrink-0" />
      <div className="flex-1">{children}</div>
    </div>
  );
}
