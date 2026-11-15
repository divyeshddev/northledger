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
  void: { label: 'Void', tone: 'neutral' },
};

export function InvoiceStatus({ status }: { status: string }) {
  const s = INVOICE[status] ?? { label: status, tone: 'neutral' as const };
  return <StatusBadge tone={s.tone}>{s.label}</StatusBadge>;
}
export const today = () => new Date().toISOString().slice(0, 10);
export const newId = () => crypto.randomUUID();
