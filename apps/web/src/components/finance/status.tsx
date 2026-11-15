import { StatusBadge } from '@/components/ui/badge';

const INVOICE: Record<
  string,
  { label: string; tone: 'neutral' | 'positive' | 'warning' | 'negative' | 'info' }
> = {
  draft: { label: 'Draft', tone: 'neutral' },
  unpaid: { label: 'Unpaid', tone: 'info' },
  partially_paid: { label: 'Partially paid', tone: 'warning' },
  paid: { label: 'Paid', tone: 'positive' },
  overdue: { label: 'Overdue', tone: 'negative' },
  written_off: { label: 'Written off', tone: 'neutral' },
  void: { label: 'Void', tone: 'neutral' },
};

export function InvoiceStatus({ status }: { status: string }) {
  const s = INVOICE[status] ?? { label: status, tone: 'neutral' as const };
  return <StatusBadge tone={s.tone}>{s.label}</StatusBadge>;
}
/** Today's date in the given IANA timezone (the corporation's or the person's), never the browser's UTC clock. */
export function todayIn(timezone: string | undefined): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone ?? 'America/Toronto',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Toronto',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  }
}
export const newId = () => crypto.randomUUID();
