import { brand } from '@/lib/brand';
import { cn } from '@/lib/utils';

/** Wordmark: a north-pointing chevron over a ledger rule, then the name in the display serif. */
export function Logo({ className, markOnly = false }: { className?: string; markOnly?: boolean }) {
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <svg
        aria-hidden
        viewBox="0 0 24 24"
        className="size-6 shrink-0"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="square"
      >
        <path d="M5 14 12 4l7 10" />
        <path d="M4 19.5h16" />
        <path d="M4 16.75h16" opacity="0.45" />
      </svg>
      {markOnly ? (
        <span className="sr-only">{brand.name}</span>
      ) : (
        <span className="font-serif text-xl tracking-tight">{brand.name}</span>
      )}
    </span>
  );
}
