'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Menu } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Logo } from './logo';
import { ThemeToggle } from './theme';
import { marketingNavigation } from '@/lib/navigation';
import { cn } from '@/lib/utils';

export function MarketingHeader() {
  const pathname = usePathname();
  const [open, setOpen] = React.useState(false);
  return (
    <header className="sticky top-0 z-20 border-b border-border bg-background">
      <div className="mx-auto flex h-16 w-full max-w-[1280px] items-center gap-6 px-4 md:px-8">
        <Link href="/" aria-label="NorthLedger home" className="text-foreground">
          <Logo />
        </Link>
        <nav aria-label="Main" className="ml-4 hidden items-center gap-1 md:flex">
          {marketingNavigation.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              aria-current={pathname === item.href ? 'page' : undefined}
              className={cn(
                'rounded-md px-3 py-2 text-sm text-muted-foreground hover:text-foreground',
                pathname === item.href && 'text-foreground underline underline-offset-8',
              )}
            >
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto hidden items-center gap-3 md:flex">
          <ThemeToggle />
          <Button asChild variant="ghost" size="sm">
            <Link href="/login">Log in</Link>
          </Button>
          <Button asChild size="sm">
            <Link href="/register">Create account</Link>
          </Button>
        </div>
        <div className="ml-auto md:hidden">
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <button
                type="button"
                aria-label="Open menu"
                className="inline-flex size-10 items-center justify-center rounded-md hover:bg-muted pointer-coarse:size-11"
              >
                <Menu aria-hidden className="size-5" />
              </button>
            </DialogTrigger>
            <DialogContent placement="left">
              <div className="flex h-16 items-center border-b border-border px-4">
                <DialogTitle className="font-sans text-base">
                  <Logo />
                </DialogTitle>
              </div>
              <DialogDescription className="sr-only">Site navigation</DialogDescription>
              <nav aria-label="Mobile" className="flex flex-col gap-1 p-3">
                {marketingNavigation.map((item) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setOpen(false)}
                    className="flex h-11 items-center rounded-md px-3 text-sm hover:bg-muted"
                  >
                    {item.label}
                  </Link>
                ))}
                <Link
                  href="/login"
                  onClick={() => setOpen(false)}
                  className="flex h-11 items-center rounded-md px-3 text-sm hover:bg-muted"
                >
                  Log in
                </Link>
                <Link
                  href="/register"
                  onClick={() => setOpen(false)}
                  className="flex h-11 items-center rounded-md px-3 text-sm font-medium hover:bg-muted"
                >
                  Create account
                </Link>
              </nav>
              <div className="px-4 pb-4">
                <ThemeToggle />
              </div>
            </DialogContent>
          </Dialog>
        </div>
      </div>
    </header>
  );
}
