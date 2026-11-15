import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { AlertTriangle, CheckCircle2, Circle, Info, XCircle } from 'lucide-react';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center gap-1.5 rounded-pill px-2.5 py-0.5 text-xs font-medium whitespace-nowrap',
  {
    variants: {
      tone: {
        neutral: 'bg-muted text-foreground',
        positive: 'bg-positive-soft text-positive-soft-foreground',
        warning: 'bg-warning-soft text-warning-soft-foreground',
        negative: 'bg-negative-soft text-negative-soft-foreground',
        info: 'bg-info-soft text-info-soft-foreground',
      },
    },
    defaultVariants: { tone: 'neutral' },
  },
);

const icons = {
  neutral: Circle,
  positive: CheckCircle2,
  warning: AlertTriangle,
  negative: XCircle,
  info: Info,
};

export interface StatusBadgeProps extends VariantProps<typeof badgeVariants> {
  children: React.ReactNode;
  className?: string;
}

/**
 * Status is always text AND an icon, never colour alone (WCAG 1.4.1). Statuses shown with this
 * component must be derived from real data by the caller; it does not decide meaning.
 */
export function StatusBadge({ tone = 'neutral', children, className }: StatusBadgeProps) {
  const Icon = icons[tone ?? 'neutral'];
  return (
    <span className={cn(badgeVariants({ tone }), className)}>
      <Icon aria-hidden className="size-3.5" />
      {children}
    </span>
  );
}
