import * as React from 'react';
import { cn } from '@/lib/utils';

/** Semantic table primitives: real <th scope>, right-aligned tabular figures, sticky header option. */
export function Table({
  className,
  label,
  ...props
}: React.ComponentProps<'table'> & { label?: string }) {
  return (
    // The wrapper scrolls sideways on narrow screens, so it must be reachable by keyboard (WCAG 2.1.1; axe
    // scrollable-region-focusable) and named for screen readers.
    <div
      className="relative w-full overflow-x-auto focus-visible:outline-2 focus-visible:outline-offset-2"
      tabIndex={0}
      role="region"
      aria-label={label ?? 'Table'}
    >
      <table
        className={cn('w-full caption-bottom border-collapse text-sm', className)}
        {...props}
      />
    </div>
  );
}
export function TableHeader({ className, ...props }: React.ComponentProps<'thead'>) {
  return <thead className={cn('border-b border-border-strong', className)} {...props} />;
}
export function TableBody({ className, ...props }: React.ComponentProps<'tbody'>) {
  return <tbody className={cn('[&_tr:last-child]:border-0', className)} {...props} />;
}
export function TableRow({ className, ...props }: React.ComponentProps<'tr'>) {
  return (
    <tr
      className={cn(
        'border-b border-border transition-colors duration-(--nl-motion-fast) hover:bg-muted/60',
        className,
      )}
      {...props}
    />
  );
}
export function TableHead({
  className,
  scope = 'col',
  numeric,
  ...props
}: React.ComponentProps<'th'> & { numeric?: boolean }) {
  return (
    <th
      scope={scope}
      className={cn(
        't-table-head h-10 px-3 text-left align-middle whitespace-nowrap',
        numeric && 'text-right',
        className,
      )}
      {...props}
    />
  );
}
export function TableCell({
  className,
  numeric,
  ...props
}: React.ComponentProps<'td'> & { numeric?: boolean }) {
  return (
    <td
      className={cn('px-3 py-3 align-middle', numeric && 'num text-right', className)}
      {...props}
    />
  );
}
export function TableCaption({ className, ...props }: React.ComponentProps<'caption'>) {
  return <caption className={cn('t-meta mt-3 text-left', className)} {...props} />;
}
