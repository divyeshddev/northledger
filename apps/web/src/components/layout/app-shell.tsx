'use client';

import * as React from 'react';
import Link from 'next/link';
import { Building2, Menu, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Logo } from './logo';
import { SidebarNav } from './sidebar-nav';
import { ThemeToggle } from './theme';
import { cn } from '@/lib/utils';

const COLLAPSE_KEY = 'nl-sidebar-collapsed';
const COLLAPSE_EVENT = 'nl-sidebar-change';

function subscribeCollapsed(cb: () => void) {
  window.addEventListener(COLLAPSE_EVENT, cb);
  window.addEventListener('storage', cb);
  return () => {
    window.removeEventListener(COLLAPSE_EVENT, cb);
    window.removeEventListener('storage', cb);
  };
}
/** In-memory copy so the toggle still works when storage is blocked (private windows). */
let memoryCollapsed: boolean | null = null;
function readCollapsed() {
  if (memoryCollapsed !== null) return memoryCollapsed;
  try {
    return localStorage.getItem(COLLAPSE_KEY) === '1';
  } catch {
    return false;
  }
}

function CorporationSwitcherPlaceholder() {
  // Inert on purpose: there are no corporations until accounts and onboarding exist (Phase 2+).
  return (
    <div
      className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground"
      aria-label="Corporation: none yet"
    >
      <Building2 aria-hidden className="size-4 shrink-0" />
      <span className="truncate">No corporation yet</span>
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const collapsed = React.useSyncExternalStore(subscribeCollapsed, readCollapsed, () => false);
  const [drawerOpen, setDrawerOpen] = React.useState(false);

  function toggle() {
    memoryCollapsed = !collapsed;
    try {
      localStorage.setItem(COLLAPSE_KEY, collapsed ? '0' : '1');
    } catch {
      /* storage blocked: the preference is simply not remembered */
    }
    window.dispatchEvent(new Event(COLLAPSE_EVENT));
  }

  return (
    <div className="min-h-dvh">
      <a
        href="#main"
        className="sr-only z-50 rounded-md bg-primary px-4 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to main content
      </a>

      {/* Sidebar: full at >=1024, icon rail 768-1023, hidden below 768 (drawer instead). */}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-30 hidden flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground sm:flex',
          collapsed ? 'w-16' : 'w-16 md:w-60',
        )}
      >
        <div
          className={cn(
            'flex h-14 items-center border-b border-sidebar-border px-4',
            collapsed ? 'justify-center px-0' : 'justify-center md:justify-start',
          )}
        >
          <Link href="/" aria-label="NorthLedger home">
            <Logo
              markOnly={collapsed}
              className={cn(!collapsed && 'max-md:[&>span:last-child]:sr-only')}
            />
          </Link>
        </div>
        <div className="flex-1 overflow-y-auto p-3">
          <div className={cn(collapsed ? '' : 'md:hidden')}>
            <SidebarNav collapsed />
          </div>
          <div className={cn(collapsed ? 'hidden' : 'hidden md:block')}>
            <SidebarNav />
          </div>
        </div>
        <div className="hidden border-t border-sidebar-border p-3 md:block">
          <button
            type="button"
            onClick={toggle}
            aria-pressed={collapsed}
            className="flex h-9 w-full items-center gap-3 rounded-md px-3 text-sm text-sidebar-muted-foreground hover:bg-sidebar-active hover:text-sidebar-active-foreground"
          >
            {collapsed ? (
              <PanelLeftOpen aria-hidden className="size-4" />
            ) : (
              <PanelLeftClose aria-hidden className="size-4" />
            )}
            <span className={cn(collapsed && 'sr-only')}>
              {collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            </span>
          </button>
        </div>
      </aside>

      <div className={cn('flex min-h-dvh flex-col', collapsed ? 'sm:pl-16' : 'sm:pl-16 md:pl-60')}>
        <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-border bg-background px-4 md:px-8">
          <div className="sm:hidden">
            <Dialog open={drawerOpen} onOpenChange={setDrawerOpen}>
              <DialogTrigger asChild>
                <button
                  type="button"
                  aria-label="Open navigation"
                  className="inline-flex size-10 items-center justify-center rounded-md hover:bg-muted pointer-coarse:size-11"
                >
                  <Menu aria-hidden className="size-5" />
                </button>
              </DialogTrigger>
              <DialogContent placement="left" className="bg-sidebar text-sidebar-foreground">
                <div className="flex h-14 items-center border-b border-sidebar-border px-4">
                  <DialogTitle className="font-sans text-base">
                    <Logo />
                  </DialogTitle>
                </div>
                <DialogDescription className="sr-only">Main navigation</DialogDescription>
                <div className="p-3">
                  <SidebarNav onNavigate={() => setDrawerOpen(false)} />
                </div>
              </DialogContent>
            </Dialog>
          </div>
          <CorporationSwitcherPlaceholder />
          <div className="ml-auto">
            <ThemeToggle />
          </div>
        </header>

        <div
          role="status"
          className="border-b border-border bg-warning-soft px-4 py-2 text-sm text-warning-soft-foreground md:px-8"
        >
          Preview build. Sign-in and saving are not available yet, so nothing on this page is real
          data.
        </div>

        <main id="main" tabIndex={-1} className="flex-1 px-4 py-8 outline-none md:px-8">
          <div className="mx-auto w-full max-w-[1280px]">{children}</div>
        </main>
      </div>
    </div>
  );
}
