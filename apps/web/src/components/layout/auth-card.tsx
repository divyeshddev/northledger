import Link from 'next/link';
import * as React from 'react';
import { Logo } from './logo';

export function AuthCard({
  title,
  description,
  children,
  footer,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-8 px-4 py-12">
      <Link href="/" aria-label="NorthLedger home" className="text-foreground">
        <Logo />
      </Link>
      <main
        id="main"
        className="w-full max-w-md rounded-md border border-border bg-card p-6 md:p-8"
      >
        <h1 className="t-page-title text-[1.75rem]">{title}</h1>
        <p className="pt-2 pb-6 text-sm text-muted-foreground">{description}</p>
        {children}
      </main>
      {footer ? <p className="text-sm text-muted-foreground">{footer}</p> : null}
    </div>
  );
}
