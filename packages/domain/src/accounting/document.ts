import { Money, allocate, RoundingPolicy } from '../money';

/**
 * Invoice and credit note arithmetic (ACCOUNTING-MODEL R1, R4). One implementation: the API calls these functions, stores the
 * results, and the database re-checks them as control totals (it does not recompute the allocation).
 *
 * Named rounding steps:
 *   LINE_TOTAL      HALF_UP_CENTS of quantity x unit price.
 *   TAX_GROUP       HALF_UP_CENTS of (sum of the line totals of the group) x rate / 100.
 *   TAX_ALLOCATION  largest remainder (`allocate`) of the group tax across its lines, weighted by line total.
 */
export type TaxCode = 'gst_hst' | 'zero_rated' | 'exempt' | 'none';

export interface DocumentLineInput {
  description: string;
  /** Decimal string, up to 4 decimal places. */
  quantity: string;
  /** Decimal string at cent precision. */
  unitPrice: string;
  taxCode: TaxCode;
  revenueAccountId?: string;
  timeEntryIds?: string[];
}

export interface ComputedLine extends DocumentLineInput {
  lineTotal: string;
  taxRate: string;
  taxAmount: string;
}

export interface ComputedDocument {
  lines: ComputedLine[];
  subtotal: string;
  taxTotal: string;
  total: string;
}

export function lineTotal(quantity: string, unitPrice: string): Money {
  return Money.parse(unitPrice).times(quantity).round(RoundingPolicy.HALF_UP_CENTS);
}

/**
 * `taxRatePercent` is the GST/HST rate in force for the place of supply on the document date (for example "13"), or null when
 * no tax may be charged (unregistered corporation). A line coded `gst_hst` with a null rate is an error: the caller must say
 * so instead of silently charging nothing.
 */
export function computeDocument(
  lines: readonly DocumentLineInput[],
  taxRatePercent: string | null,
): ComputedDocument {
  const totals = lines.map((l) => lineTotal(l.quantity, l.unitPrice));
  const taxable = lines.map((l, i) => (l.taxCode === 'gst_hst' ? i : -1)).filter((i) => i >= 0);
  if (taxable.length > 0 && taxRatePercent === null) {
    throw new RangeError('A GST/HST rate is needed to tax these lines.');
  }
  const taxes = lines.map(() => Money.zero());
  if (taxable.length > 0 && taxRatePercent !== null) {
    const base = Money.sum(taxable.map((i) => totals[i]!));
    const groupTax = base
      .times(taxRatePercent)
      .dividedBy('100')
      .round(RoundingPolicy.HALF_UP_CENTS);
    if (!base.isZero()) {
      const parts = allocate(
        groupTax,
        taxable.map((i) => totals[i]!.toString()),
      );
      taxable.forEach((lineIndex, k) => (taxes[lineIndex] = parts[k]!));
    }
  }
  const computed: ComputedLine[] = lines.map((l, i) => ({
    ...l,
    lineTotal: totals[i]!.toString(),
    taxRate: l.taxCode === 'gst_hst' ? (taxRatePercent as string) : '0',
    taxAmount: taxes[i]!.toString(),
  }));
  const subtotal = Money.sum(totals);
  const taxTotal = Money.sum(taxes);
  return {
    lines: computed,
    subtotal: subtotal.toString(),
    taxTotal: taxTotal.toString(),
    total: subtotal.add(taxTotal).toString(),
  };
}

/** Balance of an issued invoice: total less payments and credits applied. Never negative. */
export function invoiceBalance(total: string, paid: string, credited: string): string {
  const b = Money.parse(total).sub(Money.parse(paid)).sub(Money.parse(credited));
  if (b.isNegative()) throw new RangeError('More has been applied than the invoice total.');
  return b.toString();
}

export function dueDate(issueDate: string, termsDays: number): string {
  const [y, m, d] = issueDate.split('-').map(Number) as [number, number, number];
  const t = new Date(Date.UTC(y, m - 1, d + termsDays));
  return t.toISOString().slice(0, 10);
}
