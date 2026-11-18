import { describe, expect, it } from 'vitest';
import {
  buildAging,
  buildBalanceSheet,
  buildDashboard,
  buildGifiSummary,
  buildMonthlyProfitAndLoss,
  buildProfitAndLoss,
  buildTrialBalance,
  csvCell,
  equityMovement,
  reportToCsv,
  type BalanceRow,
  type OpenInvoice,
} from './index';

/**
 * A scripted year with known answers. Entries (all in the window):
 *  1. share capital:        Dr bank 10,000.00            Cr share capital 10,000.00
 *  2. invoice 1:            Dr receivable 1,130.00       Cr revenue 1,000.00, Cr GST/HST payable 130.00
 *  3. payment of invoice 1: Dr bank 1,130.00             Cr receivable 1,130.00  (invoice 1 is paid in full)
 *  4. invoice 2:            Dr receivable 565.00         Cr revenue 500.00, Cr GST/HST payable 65.00
 *  5. software expense:     Dr expense 200.00, Dr ITC receivable 26.00   Cr bank 226.00
 *  6. personal spend:       Dr shareholder loan 50.00    Cr bank 50.00 (the shareholder owes the corporation)
 */
const row = (
  code: string,
  name: string,
  accountType: BalanceRow['accountType'],
  net: string,
  extra: Partial<BalanceRow> = {},
): BalanceRow => ({
  accountId: `acc-${code}`,
  code,
  name,
  accountType,
  isContra: false,
  gifiCode: null,
  systemKey: null,
  openingNet: '0.00',
  debit: net.startsWith('-') ? '0.00' : net,
  credit: net.startsWith('-') ? net.slice(1) : '0.00',
  plNet: net,
  closingNet: net,
  ...extra,
});
const DATA: BalanceRow[] = [
  row('1010', 'Bank', 'asset', '10854.00', { systemKey: 'bank:b1', plNet: '0.00' }), // 10000+1130-226-50
  row('1100', 'Accounts receivable', 'asset', '565.00', { plNet: '0.00' }),
  row('1200', 'GST/HST receivable', 'asset', '26.00', { plNet: '0.00' }),
  row('2100', 'GST/HST payable', 'liability', '-195.00', { plNet: '0.00' }),
  row('2500', 'Shareholder loan', 'liability', '50.00', {
    systemKey: 'shareholder_loan:s1',
    plNet: '0.00',
  }),
  row('3000', 'Share capital', 'equity', '-10000.00', { plNet: '0.00' }),
  row('4000', 'Consulting revenue', 'revenue', '-1500.00'),
  row('6100', 'Software', 'expense', '200.00'),
];
// 10854+565+26 = 11445 ; 195-50+10000+1300 = 11445
const INVOICES: OpenInvoice[] = [
  {
    invoiceId: 'i2',
    invoiceNumber: 'INV-0002',
    clientName: 'Acme',
    issueDate: '2026-03-01',
    dueDate: '2026-03-31',
    balance: '565.00',
  },
  {
    invoiceId: 'i1',
    invoiceNumber: 'INV-0001',
    clientName: 'Acme',
    issueDate: '2026-02-01',
    dueDate: null,
    balance: '0.00',
  },
];

describe('reporting module on a scripted dataset', () => {
  it('trial balance balances to the cent', () => {
    const tb = buildTrialBalance(DATA);
    expect(tb.totalDebit).toBe('11695.00');
    expect(tb.totalCredit).toBe('11695.00');
    expect(tb.balanced).toBe(true);
  });
  it('profit and loss', () => {
    const pl = buildProfitAndLoss(DATA);
    expect(pl.revenue.total).toBe('1500.00');
    expect(pl.expenses.total).toBe('200.00');
    expect(pl.netIncome).toBe('1300.00');
  });
  it('GST/HST collected is a liability and the credit is not an expense', () => {
    const pl = buildProfitAndLoss(DATA);
    expect(pl.revenue.lines.map((l) => l.code)).toEqual(['4000']);
    expect(pl.expenses.lines.map((l) => l.code)).toEqual(['6100']);
    const bs = buildBalanceSheet(DATA);
    expect(bs.liabilities.lines.find((l) => l.code === '2100')?.amount).toBe('195.00');
  });
  it('balance sheet balances and net income is the unclosed earnings', () => {
    const bs = buildBalanceSheet(DATA);
    expect(bs.totalAssets).toBe('11445.00');
    expect(bs.unclosedEarnings).toBe('1300.00');
    expect(bs.totalLiabilitiesAndEquity).toBe('11445.00');
    expect(bs.balanced).toBe(true);
  });
  it('P&L net income equals the change in equity over the window', () => {
    // share capital 10,000 was contributed in the window, so the movement is capital plus income
    expect(equityMovement(DATA)).toBe('11300.00');
  });
  it('a closed year: the closing entry zeroes revenue and expense, the P&L still shows the result', () => {
    const closed = DATA.map((r) =>
      r.accountType === 'revenue' || r.accountType === 'expense'
        ? { ...r, closingNet: '0.00' }
        : r.code === '3000'
          ? { ...r, closingNet: '-11300.00' }
          : r,
    );
    expect(buildProfitAndLoss(closed).netIncome).toBe('1300.00');
    const bs = buildBalanceSheet(closed);
    expect(bs.unclosedEarnings).toBe('0.00');
    expect(bs.balanced).toBe(true);
  });
  it('receivables on the balance sheet equal the aging total', () => {
    const aging = buildAging(INVOICES, '2026-05-10');
    const ar = buildBalanceSheet(DATA).assets.lines.find((l) => l.code === '1100')!.amount;
    expect(aging.totals.total).toBe(ar);
    expect(aging.items).toHaveLength(1);
    expect(aging.items[0]).toMatchObject({ daysOverdue: 40, bucket: 'days31to60' });
  });
  it('aging buckets at their boundaries', () => {
    const mk = (due: string): OpenInvoice => ({
      invoiceId: due,
      invoiceNumber: due,
      clientName: 'c',
      issueDate: '2026-01-01',
      dueDate: due,
      balance: '1.00',
    });
    const a = buildAging(
      [
        mk('2026-06-01'),
        mk('2026-05-31'),
        mk('2026-05-02'),
        mk('2026-05-01'),
        mk('2026-03-02'),
        mk('2026-03-01'),
        mk('2026-01-01'),
      ],
      '2026-05-31',
    );
    const bucket = (d: string) => a.items.find((i) => i.invoiceId === d)!.bucket;
    expect(bucket('2026-06-01')).toBe('current');
    expect(bucket('2026-05-31')).toBe('current');
    expect(bucket('2026-05-02')).toBe('days1to30');
    expect(bucket('2026-05-01')).toBe('days1to30');
    expect(bucket('2026-03-02')).toBe('days61to90');
    expect(bucket('2026-03-01')).toBe('over90');
    expect(bucket('2026-01-01')).toBe('over90');
  });
  it('dashboard figures equal the report figures for the same window', () => {
    const d = buildDashboard(DATA, INVOICES, '2026-01-01', '2026-05-10');
    const pl = buildProfitAndLoss(DATA);
    expect(d.revenue).toBe(pl.revenue.total);
    expect(d.expenses).toBe(pl.expenses.total);
    expect(d.netIncome).toBe(pl.netIncome);
    expect(d.receivables).toBe('565.00');
    expect(d.overdueReceivables).toBe('565.00');
    expect(d.bankBalancesPerBooks).toBe('10854.00');
    expect(d.insights.map((i) => i.key)).toEqual([
      'overdue_invoices',
      'shareholder_owes_corporation',
    ]);
  });
  it('the shareholder loan in debit is flagged (and the figure is the signed ledger balance)', () => {
    const owed = DATA.map((r) => (r.code === '2500' ? { ...r, closingNet: '50.00' } : r));
    const d = buildDashboard(owed, [], '2026-01-01', '2026-05-10');
    expect(d.shareholderLoanOwedToShareholders).toBe('-50.00');
    expect(d.insights.map((i) => i.key)).toContain('shareholder_owes_corporation');
  });
  it('one shareholder in credit does not hide another who owes the corporation', () => {
    const two = [
      ...DATA.filter((r) => r.code !== '2500'),
      row('2500', 'Loan: A', 'liability', '-20000.00', {
        systemKey: 'shareholder_loan:a',
        plNet: '0.00',
      }),
      row('2501', 'Loan: B', 'liability', '10000.00', {
        systemKey: 'shareholder_loan:b',
        plNet: '0.00',
      }),
    ];
    const d = buildDashboard(two, [], '2026-01-01', '2026-05-10');
    expect(d.shareholderLoanOwedToShareholders).toBe('10000.00');
    expect(d.insights.map((i) => i.key)).toContain('shareholder_owes_corporation');
  });
  it('the period label is the requested one; aging is as of its own date', () => {
    const d = buildDashboard(DATA, INVOICES, '2025-01-01', '2025-12-31', '2026-05-10');
    expect(d.to).toBe('2025-12-31');
    expect(d.aging.asOf).toBe('2026-05-10');
  });
  it('an empty corporation has no activity and no insights', () => {
    const d = buildDashboard([], [], '2026-01-01', '2026-05-10');
    expect(d.hasActivity).toBe(false);
    expect(d.insights).toEqual([]);
    expect(d.netIncome).toBe('0.00');
  });
  it('an unbalanced ledger is surfaced, never hidden', () => {
    const broken = DATA.map((r) => (r.code === '1010' ? { ...r, closingNet: '10853.00' } : r));
    expect(buildTrialBalance(broken).balanced).toBe(false);
    expect(buildBalanceSheet(broken).balanced).toBe(false);
    expect(buildDashboard(broken, [], 'a', 'b').insights.map((i) => i.key)).toContain(
      'books_out_of_balance',
    );
  });
});

describe('CSV', () => {
  it('quotes and neutralises formulas but leaves negative numbers alone', () => {
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(csvCell('-12.50')).toBe('-12.50');
    expect(csvCell(null)).toBe('');
  });
  it('carries the header block and totals equal the on-screen totals', () => {
    const tb = buildTrialBalance(DATA);
    const csv = reportToCsv(
      'Trial balance',
      {
        corporationName: 'Acme Ltd.',
        from: '2026-01-01',
        to: '2026-05-10',
        basis: 'accrual',
        currency: 'CAD',
        generatedAt: '2026-05-10T12:00:00Z',
      },
      ['Code', 'Account', 'Debit', 'Credit'],
      [
        ...tb.lines.map((l) => [l.code, l.name, l.debit, l.credit]),
        ['', 'Total', tb.totalDebit, tb.totalCredit],
      ],
    );
    expect(csv).toContain('Basis,accrual');
    expect(csv).toContain('Currency,CAD');
    expect(csv).toContain(',Total,11695.00,11695.00');
    expect(csv.endsWith('\r\n')).toBe(true);
  });
  it('GIFI summary groups mapped accounts, signs them by statement, and lists unmapped ones separately', () => {
    const rows = [
      row('1010', 'Bank', 'asset', '300.00', { gifiCode: '1001', plNet: '0.00' }),
      row('1011', 'Savings', 'asset', '200.00', { gifiCode: '1001', plNet: '0.00' }),
      row('2100', 'Payable', 'liability', '-120.00', { gifiCode: '2620', plNet: '0.00' }),
      row('4000', 'Revenue', 'revenue', '-900.00', { gifiCode: '8000', plNet: '-900.00' }),
      row('6100', 'Software', 'expense', '150.00', { gifiCode: '8811', plNet: '150.00' }),
      row('6200', 'Odd', 'expense', '10.00', { plNet: '10.00' }),
    ];
    const g = buildGifiSummary(rows);
    expect(g.lines).toEqual([
      { statement: 'balance-sheet', gifiCode: '1001', accounts: 2, amount: '500.00' },
      { statement: 'balance-sheet', gifiCode: '2620', accounts: 1, amount: '120.00' },
      { statement: 'income-statement', gifiCode: '8000', accounts: 1, amount: '900.00' },
      { statement: 'income-statement', gifiCode: '8811', accounts: 1, amount: '150.00' },
    ]);
    expect(g.unmapped).toEqual([
      { statement: 'income-statement', code: '6200', name: 'Odd', amount: '10.00' },
    ]);
  });
  it('monthly profit and loss orders months, nets each one and totals exactly', () => {
    const m = buildMonthlyProfitAndLoss([
      { month: '2026-03-01', revenue: '400.00', expenses: '0.10' },
      { month: '2026-01-01', revenue: '1250.00', expenses: '200.20' },
    ]);
    expect(m.months.map((x) => x.month)).toEqual(['2026-01-01', '2026-03-01']);
    expect(m.months[0]!.netIncome).toBe('1049.80');
    expect(m.totalRevenue).toBe('1650.00');
    expect(m.totalExpenses).toBe('200.30');
    expect(m.totalNetIncome).toBe('1449.70');
    expect(buildMonthlyProfitAndLoss([]).totalNetIncome).toBe('0.00');
    const neg = buildMonthlyProfitAndLoss([
      { month: '2026-02-01', revenue: '-600.00', expenses: '10.00' },
    ]);
    expect(neg.months[0]!.netIncome).toBe('-610.00');
    expect(neg.totalRevenue).toBe('-600.00');
  });
});
