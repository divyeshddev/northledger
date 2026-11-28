/**
 * Incremental sync for list endpoints (docs/mobile/SYNC-AND-IDEMPOTENCY.md). `updatedSince` (ISO 8601) returns rows whose
 * `updated_at` is at or after it, oldest change first, so a client pages forward with limit/offset and stores `syncedAt`
 * of the FIRST page as its next `updatedSince`. Rows are never hard-deleted except drafts, so a client also does a full
 * refresh now and then to drop deleted drafts (no tombstones, by design: see the doc).
 */
interface Filterable {
  gte(column: string, value: string): Filterable;
  order(column: string, options?: { ascending: boolean }): Filterable;
}

export function syncStart(): string {
  return new Date().toISOString();
}

export function syncFilter<T>(query: T, q: { updatedSince?: string }): T {
  return q.updatedSince
    ? ((query as unknown as Filterable).gte('updated_at', q.updatedSince) as unknown as T)
    : query;
}

/** With `updatedSince` the order is (updated_at, id) ascending, a stable cursor; otherwise the endpoint's own order. */
export function syncOrder<T, U>(query: T, q: { updatedSince?: string }, fallback: (x: T) => U): U {
  if (!q.updatedSince) return fallback(query);
  return (query as unknown as Filterable)
    .order('updated_at', { ascending: true })
    .order('id', { ascending: true }) as unknown as U;
}

export function syncMeta(
  q: { offset: number; limit: number },
  total: number | null,
  returned: number,
  startedAt: string,
) {
  const next = q.offset + returned;
  return {
    total,
    nextOffset: total !== null && next < total && returned > 0 ? next : null,
    syncedAt: startedAt,
  };
}
