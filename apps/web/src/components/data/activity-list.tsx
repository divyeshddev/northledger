'use client';

import * as React from 'react';
import { History } from 'lucide-react';
import { LoadState } from '@/components/data/state';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { apiFetch, ApiRequestError } from '@/lib/api-fetch';
import { formatTimestamp } from '@/lib/format';
import { useApi } from '@/lib/use-api';

interface ActivityItem {
  id: number;
  createdAt: string;
  action: string;
  summary: string;
  actorName: string | null;
  changes: { field: string; before: unknown; after: unknown }[];
}
interface ActivityPage {
  items: ActivityItem[];
  next: string | null;
}

const humanField = (f: string) => f.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
const show = (v: unknown) =>
  v === null || v === undefined || v === ''
    ? 'empty'
    : typeof v === 'object'
      ? JSON.stringify(v)
      : String(v);

/** Who changed what, from the audit log. Shown only to roles that may read the audit log (the API refuses everyone else). */
export function ActivityList({ path }: { path: string }) {
  const first = useApi<ActivityPage>(path);
  const [more, setMore] = React.useState<ActivityItem[]>([]);
  const [next, setNext] = React.useState<string | null | undefined>(undefined);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const [moreError, setMoreError] = React.useState<string | null>(null);
  const cursor = next === undefined ? (first.data?.next ?? null) : next;
  const items = [...(first.data?.items ?? []), ...more];

  async function loadMore() {
    if (!cursor) return;
    setLoadingMore(true);
    setMoreError(null);
    try {
      const page = await apiFetch<ActivityPage>(
        'GET',
        `${path}${path.includes('?') ? '&' : '?'}before=${encodeURIComponent(cursor)}`,
      );
      setMore((m) => [...m, ...page.items]);
      setNext(page.next);
    } catch (e) {
      setMoreError(e instanceof ApiRequestError ? e.message : 'Could not load more.');
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <LoadState
      loading={first.loading}
      error={first.error}
      hasData={!!first.data}
      onRetry={first.reload}
    >
      {items.length === 0 ? (
        <EmptyState
          icon={<History aria-hidden />}
          title="No activity yet"
          description="Changes to this record appear here with who made them and when."
        />
      ) : (
        <ol className="flex flex-col divide-y divide-border rounded-md border border-border">
          {items.map((i) => (
            <li key={i.id} className="flex flex-col gap-1 p-4 text-sm">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-medium">{i.summary}</span>
                <span className="t-meta">
                  {i.actorName} · {formatTimestamp(i.createdAt)}
                </span>
              </div>
              {i.changes.length > 0 ? (
                <ul className="flex flex-col gap-0.5 text-muted-foreground">
                  {i.changes.slice(0, 6).map((c) => (
                    <li key={c.field}>
                      {humanField(c.field)}
                      {i.action.endsWith('.created')
                        ? `: ${show(c.after)}`
                        : i.action.endsWith('.deleted')
                          ? `: ${show(c.before)}`
                          : `: ${show(c.before)} → ${show(c.after)}`}
                    </li>
                  ))}
                  {i.changes.length > 6 ? <li>and {i.changes.length - 6} more</li> : null}
                </ul>
              ) : null}
            </li>
          ))}
        </ol>
      )}
      {moreError ? <p className="pt-2 text-sm text-negative">{moreError}</p> : null}
      {cursor ? (
        <div className="pt-3">
          <Button variant="outline" size="sm" onClick={loadMore} disabled={loadingMore}>
            {loadingMore ? 'Loading…' : 'Show earlier activity'}
          </Button>
        </div>
      ) : null}
    </LoadState>
  );
}
