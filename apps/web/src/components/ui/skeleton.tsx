import { cn } from '@/lib/utils';

/** Loading placeholder. Decorative: wrap a region in aria-busy and announce loading separately. */
export function Skeleton({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      aria-hidden
      className={cn('animate-pulse rounded-md bg-muted motion-reduce:animate-none', className)}
      {...props}
    />
  );
}
