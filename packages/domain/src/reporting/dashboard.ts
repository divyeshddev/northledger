import { Dec, parseDecimal } from '../money';
import { buildAging, type AgingReport, type OpenInvoice } from './aging';
import { buildBalanceSheet, buildProfitAndLoss, buildTrialBalance } from './statements';
import type { BalanceRow } from './types';

export interface Insight {
  key: 'overdue_invoices' | 'shareholder_owes_corporation' | 'books_out_of_balance';
  severity: 'attention' | 'info';
  message: string;
}
export interface Dashboard {
  from: string;
  to: string;
  revenue: string;
  expenses: string;
  netIncome: string;
  /** Sum of every per-account bank ledger account, per the books (not a bank statement). */
  bankBalancesPerBooks: string;
  receivables: string;
  overdueReceivables: string;
  /** Positive: the corporation owes shareholders. Negative: a shareholder owes the corporation. */
  shareholderLoanOwedToShareholders: string;
  aging: AgingReport;
  insights: Insight[];
  hasActivity: boolean;
}

/**
 * Every figure comes from the same builders the reports use (statements.ts, aging.ts): a dashboard number that differs from
 * its report for the same window is a defect. Insights are fixed rules, not estimates.
 */
export function buildDashboard(
  rows: BalanceRow[],
  openInvoices: OpenInvoice[],
  from: string,
  to: string,
  agingAsOf: string = to,
): Dashboard {
  const pl = buildProfitAndLoss(rows);
  const bs = buildBalanceSheet(rows);
  const tb = buildTrialBalance(rows);
  const sum = (pick: (r: BalanceRow) => boolean, sign: 1 | -1) =>
    rows
      .filter(pick)
      .reduce((t, r) => t.plus(parseDecimal(r.closingNet)), new Dec(0))
      .times(sign)
      .toFixed(2);
  const aging = buildAging(openInvoices, agingAsOf);
  const overdue = new Dec(aging.totals.total).minus(aging.totals.current).toFixed(2);
  const loan = sum((r) => (r.systemKey ?? '').startsWith('shareholder_loan:'), -1);
  const insights: Insight[] = [];
  if (new Dec(overdue).gt(0))
    insights.push({
      key: 'overdue_invoices',
      severity: 'attention',
      message: `${aging.items.filter((i) => i.daysOverdue > 0).length} invoice(s) are past due, totalling ${overdue} CAD.`,
    });
  // Each shareholder is judged on their own account: a credit balance for one must not hide a debit balance for another.
  const anyShareholderOwes = rows.some(
    (r) => (r.systemKey ?? '').startsWith('shareholder_loan:') && parseDecimal(r.closingNet).gt(0),
  );
  if (anyShareholderOwes)
    insights.push({
      key: 'shareholder_owes_corporation',
      severity: 'attention',
      message:
        'A shareholder owes the corporation money. Worth discussing with your accountant; NorthLedger does not calculate any tax effect.',
    });
  if (!tb.balanced || !bs.balanced)
    insights.push({
      key: 'books_out_of_balance',
      severity: 'attention',
      message:
        'The trial balance or balance sheet does not balance. Contact support: this should not happen.',
    });
  return {
    from,
    to,
    revenue: pl.revenue.total,
    expenses: pl.expenses.total,
    netIncome: pl.netIncome,
    bankBalancesPerBooks: sum((r) => (r.systemKey ?? '').startsWith('bank:'), 1),
    receivables: aging.totals.total,
    overdueReceivables: overdue,
    shareholderLoanOwedToShareholders: loan,
    aging,
    insights,
    hasActivity: tb.lines.length > 0,
  };
}
