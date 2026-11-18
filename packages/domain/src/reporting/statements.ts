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

// ── GIFI-mapped summary ─────────────────────────────────────────────────────────────────────────
export interface GifiLine {
  statement: 'balance-sheet' | 'income-statement';
  gifiCode: string;
  accounts: number;
  amount: string;
}
export interface GifiSummary {
  lines: GifiLine[];
  /** Accounts with a non-zero figure and no GIFI code. They are listed, never folded into another line. */
  unmapped: {
    statement: 'balance-sheet' | 'income-statement';
    code: string;
    name: string;
    amount: string;
  }[];
}
/**
 * Balance-sheet accounts use their closing balance (assets as debits, liabilities and equity as credits); profit-and-loss
 * accounts use the window's movement with closing entries excluded (revenue as credits, expenses as debits). Earnings of years
 * not yet closed are not an account and are not in this summary; the balance sheet shows them.
 */
export function buildGifiSummary(rows: BalanceRow[]): GifiSummary {
  const parts = rows.map((r) => {
    const income = r.accountType === 'revenue' || r.accountType === 'expense';
    const statement = income ? ('income-statement' as const) : ('balance-sheet' as const);
    const raw = net(income ? r.plNet : r.closingNet);
    const amount = r.accountType === 'asset' || r.accountType === 'expense' ? raw : raw.neg();
    return { r, statement, amount };
  });
  const groups = new Map<
    string,
    {
      statement: GifiLine['statement'];
      gifiCode: string;
      accounts: number;
      total: InstanceType<typeof Dec>;
    }
  >();
  const unmapped: GifiSummary['unmapped'] = [];
  for (const { r, statement, amount } of parts) {
    if (amount.isZero()) continue;
    if (!r.gifiCode) {
      unmapped.push({ statement, code: r.code, name: r.name, amount: text(amount) });
      continue;
    }
    const key = `${statement}:${r.gifiCode}`;
    const g = groups.get(key) ?? {
      statement,
      gifiCode: r.gifiCode,
      accounts: 0,
      total: new Dec(0),
    };
    g.accounts += 1;
    g.total = g.total.plus(amount);
    groups.set(key, g);
  }
  const order = (a: string, b: string) => a.localeCompare(b);
  return {
    lines: [...groups.values()]
      .sort((x, y) => order(x.statement, y.statement) || order(x.gifiCode, y.gifiCode))
      .map((g) => ({
        statement: g.statement,
        gifiCode: g.gifiCode,
        accounts: g.accounts,
        amount: text(g.total),
      })),
    unmapped: unmapped.sort((x, y) => order(x.code, y.code)),
  };
}

// ── revenue and expenses by month ───────────────────────────────────────────────────────────────
export interface MonthlyRow {
  /** First day of the month, YYYY-MM-DD. */
  month: string;
  revenue: string;
  expenses: string;
}
export interface MonthlyProfitAndLoss {
  months: (MonthlyRow & { netIncome: string })[];
  totalRevenue: string;
  totalExpenses: string;
  totalNetIncome: string;
}
/** From the monthly ledger read (workflow.report_monthly_pl). Months with no activity are not rows. */
export function buildMonthlyProfitAndLoss(rows: MonthlyRow[]): MonthlyProfitAndLoss {
  const months = [...rows]
    .sort((a, b) => (a.month < b.month ? -1 : a.month > b.month ? 1 : 0))
    .map((r) => ({
      month: r.month,
      revenue: text(net(r.revenue)),
      expenses: text(net(r.expenses)),
      netIncome: text(net(r.revenue).minus(net(r.expenses))),
    }));
  const rev = months.reduce((t, m) => t.plus(m.revenue), new Dec(0));
  const exp = months.reduce((t, m) => t.plus(m.expenses), new Dec(0));
  return {
    months,
    totalRevenue: text(rev),
    totalExpenses: text(exp),
    totalNetIncome: text(rev.minus(exp)),
  };
}
