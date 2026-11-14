import * as React from 'react';
import { cn } from '@/lib/utils';

export const inputClasses =
  'flex h-10 w-full rounded-md border border-input bg-card px-3 text-sm text-foreground placeholder:text-muted-foreground transition-colors duration-(--nl-motion-fast) disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-60 aria-[invalid=true]:border-negative pointer-coarse:min-h-11';

export function Input({ className, type = 'text', ...props }: React.ComponentProps<'input'>) {
  return <input type={type} className={cn(inputClasses, className)} {...props} />;
}

export function Textarea({ className, ...props }: React.ComponentProps<'textarea'>) {
  return (
    <textarea
      className={cn(inputClasses, 'h-auto min-h-24 py-2 leading-relaxed', className)}
      {...props}
    />
  );
}
