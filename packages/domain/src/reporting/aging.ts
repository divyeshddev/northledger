import { Dec, parseDecimal } from '../money';

export interface OpenInvoice {
  invoiceId: string;
  invoiceNumber: string;
  clientName: string;
  issueDate: string;
  dueDate: string | null;
  balance: string;
}
export const AGING_BUCKETS = [
  'current',
  'days1to30',
  'days31to60',
  'days61to90',
  'over90',
] as const;
export type AgingBucket = (typeof AGING_BUCKETS)[number];

export interface AgingReport {
  asOf: string;
  items: (OpenInvoice & { daysOverdue: number; bucket: AgingBucket })[];
  totals: Record<AgingBucket, string> & { total: string };
}

const dayNumber = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000);
};
export function bucketFor(daysOverdue: number): AgingBucket {
  if (daysOverdue <= 0) return 'current';
  if (daysOverdue <= 30) return 'days1to30';
  if (daysOverdue <= 60) return 'days31to60';
  if (daysOverdue <= 90) return 'days61to90';
  return 'over90';
}
/** Days past due as of a date; an invoice with no due date is aged from its issue date. */
export function buildAging(invoices: OpenInvoice[], asOf: string): AgingReport {
  const items = invoices
    .filter((i) => parseDecimal(i.balance).gt(0))
    .map((i) => {
      const daysOverdue = dayNumber(asOf) - dayNumber(i.dueDate ?? i.issueDate);
      return { ...i, daysOverdue, bucket: bucketFor(daysOverdue) };
    })
    .sort(
      (a, b) => b.daysOverdue - a.daysOverdue || a.invoiceNumber.localeCompare(b.invoiceNumber),
    );
  const t: Record<AgingBucket, InstanceType<typeof Dec>> = {
    current: new Dec(0),
    days1to30: new Dec(0),
    days31to60: new Dec(0),
    days61to90: new Dec(0),
    over90: new Dec(0),
  };
  for (const i of items) t[i.bucket] = t[i.bucket].plus(i.balance);
  const total = AGING_BUCKETS.reduce((s, b) => s.plus(t[b]), new Dec(0));
  return {
    asOf,
    items,
    totals: {
      current: t.current.toFixed(2),
      days1to30: t.days1to30.toFixed(2),
      days31to60: t.days31to60.toFixed(2),
      days61to90: t.days61to90.toFixed(2),
      over90: t.over90.toFixed(2),
      total: total.toFixed(2),
    },
  };
}
