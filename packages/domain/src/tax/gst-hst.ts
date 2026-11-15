import { Money, RoundingPolicy } from '../money';
import type { PostingLine } from '../accounting/rules';
import { buildEstimate, type EstimateInfo, type RuleVersionRef } from './estimate';

/**
 * GST/HST worksheet and Quick Method (spec Part 14; ACCOUNTING-MODEL R13). The figures come from the ledger (SQL aggregates);
 * the arithmetic lives here, once. Every rounding step is named: QUICK_GROUP_ROUNDING and QUICK_CREDIT_ROUNDING are both
 * HALF_UP_CENTS (a choice of ours; CRA's rounding rule for the Quick Method is not verified).
 */
export const QUICK_GROUP_ROUNDING = RoundingPolicy.HALF_UP_CENTS;
export const QUICK_CREDIT_ROUNDING = RoundingPolicy.HALF_UP_CENTS;

export interface AmountByCode {
  taxCode: string;
  amount: string;
}

export interface WorksheetFigures {
  taxCollected: string;
  itcClaimed: string;
  salesTotal: string;
  restrictedInputTax: string;
  revenueByCode: AmountByCode[];
  taxByCode: AmountByCode[];
  lateCorrectionLines: number;
  quickTaxableBefore: string;
}

export interface QuickRate {
  rateColumn: number;
  applicableRate: string;
  remittancePercent: string;
  id?: string | null;
  verificationStatus?: RuleVersionRef['verificationStatus'];
  sourceUrl?: string;
  verifiedAt?: string | null;
}

export interface QuickInputs {
  /** The column of the supplier's province of permanent establishment (1 to 4), or null when unknown. */
  rateColumn: number | null;
  rates: readonly QuickRate[];
  creditPercent: string;
  creditCap: string;
  /** The rule rows behind creditPercent and creditCap, for the transparency block. */
  creditRuleRefs?: RuleVersionRef[];
}

/** 'gst_hst:ON:13' -> { jurisdiction: 'ON', rate: '13' }; any other code -> null. */
export function parseTaxCode(code: string): { jurisdiction: string; rate: string } | null {
  const m = /^gst_hst:([A-Z]{2}):([0-9]+(?:\.[0-9]+)?)$/.exec(code);
  return m ? { jurisdiction: m[1]!, rate: m[2]! } : null;
}

export interface QuickGroup {
  taxCode: string;
  applicableRate: string;
  taxIncludedBase: string;
  remittancePercent: string | null;
  remittance: string | null;
}

export interface QuickEstimate {
  available: boolean;
  /** Why it is not available (no column for the province, no rate for a tax rate). */
  reason: string | null;
  groups: QuickGroup[];
  taxIncludedTotal: string;
  grossRemittance: string | null;
  creditBase: string;
  credit: string;
  /** The estimated remittance before input tax credits on capital purchases. */
  estimatedRemittance: string | null;
}

/** The Quick Method remittance estimate for one period. All amounts are tax-included revenue of taxable (not zero-rated) supplies. */
export function estimateQuickMethod(f: WorksheetFigures, q: QuickInputs): QuickEstimate {
  const byCode = new Map<string, Money>();
  for (const r of f.revenueByCode) {
    if (parseTaxCode(r.taxCode))
      byCode.set(r.taxCode, (byCode.get(r.taxCode) ?? Money.zero()).add(Money.parse(r.amount)));
  }
  for (const t of f.taxByCode) {
    if (parseTaxCode(t.taxCode))
      byCode.set(t.taxCode, (byCode.get(t.taxCode) ?? Money.zero()).add(Money.parse(t.amount)));
  }
  const groups: QuickGroup[] = [];
  let total = Money.zero();
  let gross = Money.zero();
  let missing: string | null = null;
  for (const [code, base] of [...byCode.entries()].sort(([a], [b]) =>
    a < b ? -1 : a > b ? 1 : 0,
  )) {
    const parts = parseTaxCode(code)!;
    const rate =
      q.rateColumn == null
        ? undefined
        : q.rates.find(
            (r) => r.rateColumn === q.rateColumn && Number(r.applicableRate) === Number(parts.rate),
          );
    total = total.add(base);
    if (!rate) {
      missing ??=
        q.rateColumn == null
          ? 'The province of your permanent establishment has no Quick Method column on file for this period.'
          : `No Quick Method remittance rate is on file for supplies taxed at ${parts.rate}% in column ${q.rateColumn}.`;
      groups.push({
        taxCode: code,
        applicableRate: parts.rate,
        taxIncludedBase: base.toString(),
        remittancePercent: null,
        remittance: null,
      });
      continue;
    }
    const remit = base.times(rate.remittancePercent).dividedBy('100').round(QUICK_GROUP_ROUNDING);
    gross = gross.add(remit);
    groups.push({
      taxCode: code,
      applicableRate: parts.rate,
      taxIncludedBase: base.toString(),
      remittancePercent: rate.remittancePercent,
      remittance: remit.toString(),
    });
  }
  // The 1% credit applies to the first $30,000 of tax-included eligible revenue in each fiscal year, across periods.
  const before = Money.parse(f.quickTaxableBefore);
  const room = Money.parse(q.creditCap).sub(before.isNegative() ? Money.zero() : before);
  const roomPositive = room.isNegative() ? Money.zero() : room;
  const eligible = total.isNegative() ? Money.zero() : total;
  const creditBase = eligible.compare(roomPositive) > 0 ? roomPositive : eligible;
  const credit = creditBase.times(q.creditPercent).dividedBy('100').round(QUICK_CREDIT_ROUNDING);
  const net = gross.sub(credit);
  return {
    available: missing === null,
    reason: missing,
    groups,
    taxIncludedTotal: total.toString(),
    grossRemittance: missing ? null : gross.toString(),
    creditBase: creditBase.toString(),
    credit: credit.toString(),
    estimatedRemittance: missing ? null : (net.isNegative() ? Money.zero() : net).toString(),
  };
}

export interface Worksheet {
  method: 'regular' | 'quick';
  salesTotal: string;
  taxCollected: string;
  itcClaimed: string;
  restrictedInputTax: string;
  /** Regular method: collected less ITCs. Quick Method: the estimated remittance less capital ITCs (needs the remittance). */
  estimatedNetTax: string | null;
  quick: QuickEstimate | null;
  lateCorrectionLines: number;
  estimate: EstimateInfo;
}

export function buildWorksheet(i: {
  method: 'regular' | 'quick';
  figures: WorksheetFigures;
  quick?: QuickInputs;
  provinceLabel: string;
  taxYear: number;
  calculatedAt: string;
  ruleVersions: RuleVersionRef[];
}): Worksheet {
  const f = i.figures;
  const quick = i.method === 'quick' && i.quick ? estimateQuickMethod(f, i.quick) : null;
  const regularNet = Money.parse(f.taxCollected).sub(Money.parse(f.itcClaimed));
  const net =
    i.method === 'regular'
      ? regularNet.toString()
      : quick?.estimatedRemittance
        ? Money.parse(quick.estimatedRemittance).sub(Money.parse(f.itcClaimed)).toString()
        : null;
  return {
    method: i.method,
    salesTotal: f.salesTotal,
    taxCollected: f.taxCollected,
    itcClaimed: f.itcClaimed,
    restrictedInputTax: f.restrictedInputTax,
    estimatedNetTax: net,
    quick,
    lateCorrectionLines: f.lateCorrectionLines,
    estimate: buildEstimate({
      jurisdiction: i.provinceLabel,
      taxYear: i.taxYear,
      ruleVersions: i.ruleVersions,
      calculatedAt: i.calculatedAt,
      assumptions: [
        'Figures are built from the ledger, by the period each transaction is reported in.',
        'The line names follow the structure of the CRA return but are not matched to form line numbers.',
        ...(i.method === 'quick'
          ? [
              'Quick Method: the remittance rate depends on the province of your permanent establishment and the tax rate on each supply; only the services group is used.',
              'No input tax credit is claimed on operating expenses under the Quick Method.',
              'Use the remittance on your actual return when you record it; NorthLedger posts what you enter.',
            ]
          : []),
        'Weekends and holidays are not applied to the due date: confirm it.',
      ],
    }),
  };
}

const money = (v: string) => Money.parse(v);
function side(amount: Money, positiveIs: 'debit' | 'credit', key: string): PostingLine[] {
  if (amount.isZero()) return [];
  const pos = amount.isPositive();
  const dr = positiveIs === 'debit' ? pos : !pos;
  const a = amount.abs().toString();
  return [dr ? { systemKey: key, debit: a } : { systemKey: key, credit: a }];
}

/**
 * R13: the return as one balanced entry dated at the period end. X = tax collected, Y = ITCs claimed, R = the Quick Method
 * remittance the user entered from the return. Regular: Dr X collected, Cr Y ITC, net X - Y to payable. Quick: income X - R,
 * payable R - Y. A negative amount flips its side, so a refund (Y > X) and a nil return work. Returns [] for a nil return.
 */
export function buildGstHstFiling(i: {
  taxCollected: string;
  itcClaimed: string;
  method: 'regular' | 'quick';
  quickRemittance?: string | null;
}): PostingLine[] {
  const x = money(i.taxCollected);
  const y = money(i.itcClaimed);
  const lines: PostingLine[] = [
    ...side(x, 'debit', 'gst_collected'),
    ...side(y, 'credit', 'itc_receivable'),
  ];
  if (i.method === 'quick') {
    const r = money(i.quickRemittance ?? '0.00');
    lines.push(
      ...side(x.sub(r), 'credit', 'quick_method_income'),
      ...side(r.sub(y), 'credit', 'gst_net_payable'),
    );
  } else {
    lines.push(...side(x.sub(y), 'credit', 'gst_net_payable'));
  }
  return lines;
}

/** R13b: a remittance, instalment or payment of a balance from before NorthLedger (Dr payable, Cr bank) or a refund received (Dr bank, Cr payable). */
export function buildGstHstPayment(i: {
  kind: 'remittance' | 'refund_received' | 'instalment' | 'prior_balance';
  bankAccountId: string;
  amount: string;
}): PostingLine[] {
  const bank = `bank:${i.bankAccountId}`;
  return i.kind === 'refund_received'
    ? [
        { systemKey: bank, debit: i.amount },
        { systemKey: 'gst_net_payable', credit: i.amount },
      ]
    : [
        { systemKey: 'gst_net_payable', debit: i.amount },
        { systemKey: bank, credit: i.amount },
      ];
}

export interface QuarterRevenue {
  quarterStart: string;
  revenue: string;
  tax: string;
}

export interface ThresholdAdvisory {
  kind: 'small_supplier' | 'quick_method_limit';
  level: 'none' | 'notice';
  message: string;
  amount: string;
  threshold: string;
  estimate: EstimateInfo;
}

function trailing(quarters: readonly QuarterRevenue[], n: number, withTax: boolean): Money {
  const sorted = [...quarters].sort((a, b) => (a.quarterStart < b.quarterStart ? -1 : 1)).slice(-n);
  return Money.sum(sorted.map((q) => money(q.revenue).add(withTax ? money(q.tax) : Money.zero())));
}

/** Advisory only: never a registration determination (spec 14.2). */
export function smallSupplierAdvisory(i: {
  quarters: readonly QuarterRevenue[];
  threshold: string;
  registered: boolean;
  ruleVersions: RuleVersionRef[];
  calculatedAt: string;
  taxYear: number;
}): ThresholdAdvisory {
  const sorted = [...i.quarters].sort((a, b) => (a.quarterStart < b.quarterStart ? -1 : 1));
  const last4 = trailing(sorted, 4, false);
  const single = sorted.reduce(
    (m, q) => (money(q.revenue).compare(m) > 0 ? money(q.revenue) : m),
    Money.zero(),
  );
  const worst = last4.compare(single) > 0 ? last4 : single;
  const over = worst.compare(money(i.threshold)) > 0;
  return {
    kind: 'small_supplier',
    level: over && !i.registered ? 'notice' : 'none',
    message: i.registered
      ? 'The corporation is registered for GST/HST, so the small-supplier threshold does not apply to it.'
      : over
        ? 'Your recorded revenue is above the small-supplier threshold in a single quarter or over the last four quarters. Registration may be required: talk to your accountant. This is not a determination.'
        : 'Your recorded revenue is below the small-supplier threshold. This is an advisory, not a registration determination: associated businesses and other facts also matter.',
    amount: worst.toString(),
    threshold: i.threshold,
    estimate: buildEstimate({
      jurisdiction: 'Canada (GST/HST)',
      taxYear: i.taxYear,
      ruleVersions: i.ruleVersions,
      calculatedAt: i.calculatedAt,
      assumptions: [
        'Revenue is taken from your ledger revenue accounts, tax excluded, by calendar quarter.',
        'Only this corporation is counted, not associated businesses.',
      ],
    }),
  };
}

/** The $400,000 Quick Method eligibility test, tax included, over the last four quarters. Advisory only. */
export function quickMethodLimitAdvisory(i: {
  quarters: readonly QuarterRevenue[];
  limit: string;
  ruleVersions: RuleVersionRef[];
  calculatedAt: string;
  taxYear: number;
}): ThresholdAdvisory {
  const total = trailing(i.quarters, 4, true);
  const over = total.compare(money(i.limit)) > 0;
  return {
    kind: 'quick_method_limit',
    level: over ? 'notice' : 'none',
    message: over
      ? 'Your recorded revenue (tax included) over the last four quarters is above the Quick Method limit. The method may no longer be available to you: talk to your accountant.'
      : 'Your recorded revenue (tax included) over the last four quarters is within the Quick Method limit. Other conditions apply, including the types of services excluded from the method.',
    amount: total.toString(),
    threshold: i.limit,
    estimate: buildEstimate({
      jurisdiction: 'Canada (GST/HST)',
      taxYear: i.taxYear,
      ruleVersions: i.ruleVersions,
      calculatedAt: i.calculatedAt,
      assumptions: [
        'The CRA test uses fiscal quarters and includes associated businesses; this uses calendar quarters and this corporation only.',
      ],
    }),
  };
}

export interface DatedRate {
  scope: string;
  value: string;
  effectiveFrom: string;
  effectiveTo: string | null;
}

/**
 * The rate in force for a jurisdiction on a date (effective-dated, inclusive at both ends). A rate change on a date changes
 * only documents dated on or after it: this is the one lookup the API uses for invoices and credit notes.
 */
export function pickRate(
  rows: readonly DatedRate[],
  jurisdiction: string,
  date: string,
): string | null {
  const hit = rows.find(
    (r) =>
      r.scope === jurisdiction &&
      r.effectiveFrom <= date &&
      (r.effectiveTo === null || r.effectiveTo >= date),
  );
  return hit ? hit.value : null;
}
