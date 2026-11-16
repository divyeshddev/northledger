import { Dec, parseDecimal } from '../money';
import type { AccountType, BalanceRow } from './types';

/** The one place account figures become statement figures. Dashboard, reports and exports all call these. */
const net = (s: string) => parseDecimal(s);
const text = (d: InstanceType<typeof Dec>) => d.toFixed(2);
const sum = (rows: BalanceRow[], pick: (r: BalanceRow) => InstanceType<typeof Dec>) =>
  rows.reduce((t, r) => t.plus(pick(r)), new Dec(0));
const byCode = (a: BalanceRow, b: BalanceRow) => a.code.localeCompare(b.code);

export interface StatementLine {
  accountId: string;
  code: string;
  name: string;
  amount: string;
}
export interface StatementSection {
  title: string;
  lines: StatementLine[];
  total: string;
}

function section(
  title: string,
  rows: BalanceRow[],
  amount: (r: BalanceRow) => InstanceType<typeof Dec>,
): StatementSection {
  const lines = rows
    .map((r) => ({ r, a: amount(r) }))
    .filter(({ a }) => !a.isZero())
    .sort((x, y) => byCode(x.r, y.r))
    .map(({ r, a }) => ({ accountId: r.accountId, code: r.code, name: r.name, amount: text(a) }));
  return { title, lines, total: text(lines.reduce((t, l) => t.plus(l.amount), new Dec(0))) };
}

const ofType = (rows: BalanceRow[], t: AccountType) => rows.filter((r) => r.accountType === t);

// ── trial balance ───────────────────────────────────────────────────────────────────────────────
export interface TrialBalance {
  lines: { accountId: string; code: string; name: string; debit: string; credit: string }[];
  totalDebit: string;
  totalCredit: string;
  balanced: boolean;
}
export function buildTrialBalance(rows: BalanceRow[]): TrialBalance {
  const lines = rows
    .map((r) => ({ r, n: net(r.closingNet) }))
    .filter(({ n }) => !n.isZero())
    .sort((x, y) => byCode(x.r, y.r))
    .map(({ r, n }) => ({
      accountId: r.accountId,
      code: r.code,
      name: r.name,
      debit: n.gt(0) ? text(n) : '0.00',
      credit: n.lt(0) ? text(n.abs()) : '0.00',
    }));
  const totalDebit = lines.reduce((t, l) => t.plus(l.debit), new Dec(0));
  const totalCredit = lines.reduce((t, l) => t.plus(l.credit), new Dec(0));
  return {
    lines,
    totalDebit: text(totalDebit),
    totalCredit: text(totalCredit),
    balanced: totalDebit.eq(totalCredit),
  };
}

// ── profit and loss (closing entries excluded, so a closed year still shows its result) ────────
export interface ProfitAndLoss {
  revenue: StatementSection;
  expenses: StatementSection;
  netIncome: string;
}
export function buildProfitAndLoss(rows: BalanceRow[]): ProfitAndLoss {
  const revenue = section('Revenue', ofType(rows, 'revenue'), (r) => net(r.plNet).neg());
  const expenses = section('Expenses', ofType(rows, 'expense'), (r) => net(r.plNet));
  return {
    revenue,
    expenses,
    netIncome: text(new Dec(revenue.total).minus(expenses.total)),
  };
}

// ── balance sheet ───────────────────────────────────────────────────────────────────────────────
export interface BalanceSheet {
  assets: StatementSection;
  liabilities: StatementSection;
  equity: StatementSection;
  /** Revenue less expenses of years not yet closed into retained earnings. */
  unclosedEarnings: string;
  totalAssets: string;
  totalLiabilitiesAndEquity: string;
  balanced: boolean;
}
export function buildBalanceSheet(rows: BalanceRow[]): BalanceSheet {
  const assets = section('Assets', ofType(rows, 'asset'), (r) => net(r.closingNet));
  const liabilities = section('Liabilities', ofType(rows, 'liability'), (r) =>
    net(r.closingNet).neg(),
  );
  const equity = section('Equity', ofType(rows, 'equity'), (r) => net(r.closingNet).neg());
  const unclosed = sum([...ofType(rows, 'revenue'), ...ofType(rows, 'expense')], (r) =>
    net(r.closingNet),
  ).neg();
  const liabEq = new Dec(liabilities.total).plus(equity.total).plus(unclosed);
  return {
    assets,
    liabilities,
    equity,
    unclosedEarnings: text(unclosed),
    totalAssets: assets.total,
    totalLiabilitiesAndEquity: text(liabEq),
    balanced: new Dec(assets.total).eq(liabEq),
  };
}

/** Change in equity over the window from the balance rows: closing less opening of equity plus unclosed earnings. */
export function equityMovement(rows: BalanceRow[]): string {
  const equity = sum(ofType(rows, 'equity'), (r) =>
    net(r.closingNet).minus(net(r.openingNet)),
  ).neg();
  const earningsClose = sum([...ofType(rows, 'revenue'), ...ofType(rows, 'expense')], (r) =>
    net(r.closingNet),
  ).neg();
  const earningsOpen = sum([...ofType(rows, 'revenue'), ...ofType(rows, 'expense')], (r) =>
    net(r.openingNet),
  ).neg();
  return text(equity.plus(earningsClose).minus(earningsOpen));
}
