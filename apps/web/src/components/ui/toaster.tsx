'use client';

import { Toaster as Sonner } from 'sonner';

/** Toasts render in an aria-live region (provided by sonner). Styled from tokens, not sonner's palette. */
export function Toaster() {
  return (
    <Sonner
      position="bottom-right"
      duration={5000}
      visibleToasts={3}
      toastOptions={{
        unstyled: true,
        classNames: {
          toast:
            'flex w-[min(24rem,calc(100vw-2rem))] items-start gap-3 rounded-md border border-border-strong bg-card p-4 text-sm text-card-foreground shadow-overlay',
          title: 'font-medium',
          description: 'text-muted-foreground',
          actionButton: 'rounded-md bg-primary px-3 py-1.5 text-primary-foreground',
          closeButton: 'text-muted-foreground',
        },
      }}
    />
  );
}

export { toast } from 'sonner';
