import { Dec } from '@northledger/domain/money';

/**
 * Row mapping between the database (snake_case, numerics as JSON numbers) and the API (camelCase, decimals as strings).
 * Money and quantities leave the API as exact decimal strings, never as JS numbers (CLAUDE.md §7).
 */
const toCamelKey = (s: string) => s.replace(/_([a-z0-9])/g, (_m, c: string) => c.toUpperCase());
const toSnakeKey = (s: string) => s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);

/** Decimal columns by snake_case name with their number of places. */
export type DecimalColumns = Record<string, number>;

export function toApi<T extends object>(
  row: T,
  decimals: DecimalColumns = {},
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    const places = decimals[k];
    out[toCamelKey(k)] =
      places !== undefined && v !== null && v !== undefined
        ? new Dec(String(v)).toFixed(places)
        : v;
  }
  return out;
}

/** camelCase request keys to snake_case columns; `undefined` values are dropped, `null` is kept (it clears a field). */
export function toColumns(body: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(body)) if (v !== undefined) out[toSnakeKey(k)] = v;
  return out;
}

/**
 * A search term made safe for PostgREST `or()` / `ilike` filters: only letters, digits, spaces and a few harmless
 * punctuation marks survive, so a term can never add a filter or a wildcard of its own.
 */
export function searchPattern(q: string | undefined): string | null {
  if (!q) return null;
  const clean = q
    .replace(/[^\p{L}\p{N} .@_'&-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return clean === '' ? null : `%${clean}%`;
}
