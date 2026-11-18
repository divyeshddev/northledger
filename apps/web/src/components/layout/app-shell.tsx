'use client';

import * as React from 'react';
import Link from 'next/link';
import { Building2, LogOut, Menu, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { useRouter } from 'next/navigation';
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
import { ResponsibilityNotice } from './responsibility-notice';
import type { NavGroup } from '@/lib/navigation';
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

export interface ShellCorporation {
  id: string;
  label: string;
  workspaceName: string;
}

/**
 * Switches the corporation the pages show. The choice is a UI preference kept in a cookie; it is a REQUEST that every
 * page, API route and database query re-checks against the caller's access (it never grants anything).
 */
function CorporationSwitcher({
  corporations,
  selectedId,
}: {
  corporations: ShellCorporation[];
  selectedId: string | null;
}) {
  const router = useRouter();
  if (corporations.length === 0) {
    return (
      <div className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
        <Building2 aria-hidden className="size-4 shrink-0" />
        <span className="truncate">No corporation</span>
      </div>
    );
  }
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2 text-sm sm:flex-none">
      <Building2 aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      <label className="sr-only" htmlFor="corporation-switcher">
        Corporation
      </label>
      <select
        id="corporation-switcher"
        value={selectedId ?? ''}
        onChange={(e) => {
          document.cookie = `nl-corporation=${encodeURIComponent(e.target.value)}; path=/; max-age=31536000; samesite=lax`;
          router.refresh();
        }}
        className="h-9 w-full max-w-[16rem] min-w-0 truncate rounded-md border border-input bg-background px-2 text-sm text-foreground pointer-coarse:h-11"
      >
        {corporations.map((c) => (
          <option key={c.id} value={c.id}>
            {c.workspaceName ? `${c.label} — ${c.workspaceName}` : c.label}
          </option>
        ))}
      </select>
    </div>
  );
}

export function AppShell({
  children,
  navigation,
  corporations,
  selectedCorporationId,
  userLabel,
}: {
  children: React.ReactNode;
  navigation: NavGroup[];
  corporations: ShellCorporation[];
  selectedCorporationId: string | null;
  userLabel: string;
}) {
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
            <SidebarNav groups={navigation} collapsed />
          </div>
          <div className={cn(collapsed ? 'hidden' : 'hidden md:block')}>
            <SidebarNav groups={navigation} />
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
                  <SidebarNav groups={navigation} onNavigate={() => setDrawerOpen(false)} />
                </div>
              </DialogContent>
            </Dialog>
          </div>
          <CorporationSwitcher corporations={corporations} selectedId={selectedCorporationId} />
          <div className="ml-auto flex shrink-0 items-center gap-2 sm:gap-3">
            <span
              className="hidden max-w-[14rem] truncate text-sm text-muted-foreground md:inline"
              title={userLabel}
            >
              {userLabel}
            </span>
            <ThemeToggle />
            <form method="post" action="/auth/logout">
              <button
                type="submit"
                className="inline-flex h-9 items-center gap-2 rounded-md border border-border px-3 text-sm hover:bg-muted pointer-coarse:h-11"
              >
                <LogOut aria-hidden className="size-4" />
                <span className="max-sm:sr-only">Log out</span>
              </button>
            </form>
          </div>
        </header>

        <div
          role="status"
          className="border-b border-border bg-warning-soft px-4 py-2 text-sm text-warning-soft-foreground md:px-8"
        >
          Invoices, payments, expenses, mileage, the shareholder loan, payroll records, dividends
          and GST/HST returns are real in this version and post to the ledger. The dashboard and the
          main reports (profit and loss, balance sheet, trial balance, general ledger and
          receivables aging) read from the ledger; the other reports and the year-end package are
          not built yet. Payroll amounts are entered by you, not calculated, and tax figures are
          estimates that no CPA has validated: confirm them with your accountant.
        </div>

        <main id="main" tabIndex={-1} className="flex-1 px-4 py-8 outline-none md:px-8">
          <div className="mx-auto w-full max-w-[1280px]">{children}</div>
        </main>
        <footer className="border-t border-border px-4 py-4 md:px-8">
          <ResponsibilityNotice className="mx-auto max-w-[1280px]" />
        </footer>
      </div>
    </div>
  );
}
