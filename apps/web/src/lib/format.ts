import { toYMD, type IsoDate } from '@northledger/domain/dates';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2026-11-02" → "Nov 2, 2026". Date-only values never pass through a Date object, so no timezone can shift them. */
export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '';
  const { year, month, day } = toYMD(iso as IsoDate);
  return `${MONTHS[month - 1]} ${day}, ${year}`;
}

/** An instant (audit rows, upload times) in the viewer's locale. */
export function formatTimestamp(ts: string | null | undefined): string {
  if (!ts) return '';
  return new Intl.DateTimeFormat('en-CA', { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(ts),
  );
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatQuantity(quantity: string, unit: 'hours' | 'days'): string {
  return `${quantity} ${unit === 'hours' ? 'h' : unit === 'days' ? 'd' : ''}`.trim();
}

/** "2026-11-14" in the given IANA timezone: the corporation's day, not the browser's. */
export function todayIn(timezone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(new Date());
}
