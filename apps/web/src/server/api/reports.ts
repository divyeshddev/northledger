import 'server-only';
import {
  buildAging,
  buildBalanceSheet,
  buildDashboard,
  buildProfitAndLoss,
  buildTrialBalance,
  buildGifiSummary,
  buildMonthlyProfitAndLoss,
  reportToCsv,
  type AccountType,
  type BalanceRow,
  type OpenInvoice,
  type ReportContext,
} from '@northledger/domain/reporting';
import type { ReportQuery, ReportName } from '@northledger/validation';
import { workflow } from '../services/workflows';
import type { TenantContext } from './guards';
import { dbCall } from './db';
import { problems } from './problem';
import { toApi } from './rows';

type Json = Record<string, unknown>;

/** The one reader of the ledger for reports and the dashboard. Everything else is built from these rows. */
export async function loadBalances(
  ctx: TenantContext,
  from: string,
  to: string,
): Promise<BalanceRow[]> {
  const raw = await workflow<Json[]>('report_balances', {
    p_actor_user_id: ctx.userId,
    p_corporation_id: ctx.corporationId,
    p_from: from,
    p_to: to,
  });
  return raw.map((r) => ({
    accountId: String(r.account_id),
    code: String(r.code),
    name: String(r.name),
    accountType: r.account_type as AccountType,
    isContra: Boolean(r.is_contra),
    gifiCode: (r.gifi_code as string | null) ?? null,
    systemKey: (r.system_key as string | null) ?? null,
    openingNet: String(r.opening_net),
    debit: String(r.debit),
    credit: String(r.credit),
    plNet: String(r.pl_net),
    closingNet: String(r.closing_net),
  }));
}

/** Issued invoices with a balance, today. Aging is always as of today because balances are today's balances. */
export async function loadOpenInvoices(ctx: TenantContext): Promise<OpenInvoice[]> {
  const data = await dbCall(
    ctx.supabase
      .from('invoice_overview' as never)
      .select('id, invoice_number, client_name, issue_date, due_date, balance')
      .eq('corporation_id', ctx.corporationId)
      .eq('status', 'issued')
      .limit(5000) as never,
  );
  return ((data ?? []) as unknown as Json[]).map((r) => ({
    invoiceId: String(r.id),
    invoiceNumber: String(r.invoice_number),
    clientName: String(r.client_name),
    issueDate: String(r.issue_date),
    dueDate: (r.due_date as string | null) ?? null,
    balance: String(r.balance),
  }));
}

async function context(ctx: TenantContext, q: ReportQuery): Promise<ReportContext> {
  const data = await dbCall(
    ctx.supabase
      .from('corporations')
      .select('legal_name')
      .eq('id', ctx.corporationId)
      .maybeSingle() as never,
  );
  const name = (data as { legal_name?: string } | null)?.legal_name;
  if (!name) throw problems.notFound();
  return {
    corporationName: name,
    from: q.from,
    to: q.to,
    basis: 'accrual',
    currency: 'CAD',
    generatedAt: new Date().toISOString(),
  };
}

const today = () => new Date().toISOString().slice(0, 10);

export interface ReportResult {
  body: Json;
  csv: () => string;
}

/** Builds one report from the shared builders. The CSV is made from the same object the screen shows. */
export async function runReport(
  ctx: TenantContext,
  report: ReportName,
  q: ReportQuery,
): Promise<ReportResult> {
  const meta = await context(ctx, q);
  const head = { from: q.from, to: q.to, basis: meta.basis, currency: meta.currency };
  if (report === 'dashboard') {
    const [rows, open] = await Promise.all([
      loadBalances(ctx, q.from, q.to),
      loadOpenInvoices(ctx),
    ]);
    const d = buildDashboard(rows, open, q.from, q.to, today());
    return { body: { ...head, ...d }, csv: () => '' };
  }
  if (report === 'ar-aging') {
    const aging = buildAging(await loadOpenInvoices(ctx), today());
    return {
      body: { ...head, ...aging },
      csv: () =>
        reportToCsv(
          'Accounts receivable aging',
          { ...meta, from: aging.asOf, to: aging.asOf },
          ['Invoice', 'Client', 'Issued', 'Due', 'Days overdue', 'Bucket', 'Balance'],
          [
            ...aging.items.map((i) => [
              i.invoiceNumber,
              i.clientName,
              i.issueDate,
              i.dueDate,
              i.daysOverdue,
              i.bucket,
              i.balance,
            ]),
            ['Total', '', '', '', '', '', aging.totals.total],
          ],
        ),
    };
  }
  if (report === 'general-ledger') {
    if (!q.accountId)
      throw problems.invalid('Choose an account.', { fields: { accountId: 'Choose an account.' } });
    const gl = await workflow<Json>('report_general_ledger', {
      p_actor_user_id: ctx.userId,
      p_corporation_id: ctx.corporationId,
      p_account_id: q.accountId,
      p_from: q.from,
      p_to: q.to,
    });
    const lines = (gl.lines as Json[]) ?? [];
    if (q.format === 'csv' && gl.truncated === true)
      throw problems.invalid(
        'This general ledger has more than 2,000 lines, so a file would be incomplete. Choose a shorter period and export again.',
      );
    return {
      body: { ...head, ...toApi(gl), lines: lines.map((l) => toApi(l)) },
      csv: () =>
        reportToCsv(
          `General ledger: ${String(gl.code)} ${String(gl.name)}`,
          meta,
          ['Date', 'Description', 'Source', 'Debit', 'Credit'],
          [
            ['', 'Opening balance (debit less credit)', '', String(gl.opening_net), ''],
            ...lines.map((l) => [
              String(l.entry_date),
              String(l.description ?? l.memo ?? ''),
              String(l.source_type),
              String(l.debit),
              String(l.credit),
            ]),
          ],
        ),
    };
  }
  if (report === 'monthly-pl') {
    const raw = await workflow<Json[]>('report_monthly_pl', {
      p_actor_user_id: ctx.userId,
      p_corporation_id: ctx.corporationId,
      p_from: q.from,
      p_to: q.to,
    });
    const mp = buildMonthlyProfitAndLoss(
      raw.map((r) => ({
        month: String(r.month),
        revenue: String(r.revenue),
        expenses: String(r.expenses),
      })),
    );
    return {
      body: { ...head, ...mp },
      csv: () =>
        reportToCsv(
          'Revenue and expenses by month',
          meta,
          ['Month', 'Revenue', 'Expenses', 'Net income'],
          [
            ...mp.months.map((m) => [m.month.slice(0, 7), m.revenue, m.expenses, m.netIncome]),
            ['Total', mp.totalRevenue, mp.totalExpenses, mp.totalNetIncome],
          ],
        ),
    };
  }
  const rows = await loadBalances(ctx, q.from, q.to);
  if (report === 'gifi-summary') {
    const g = buildGifiSummary(rows);
    return {
      body: { ...head, ...g },
      csv: () =>
        reportToCsv(
          'GIFI summary',
          meta,
          ['Statement', 'GIFI code', 'Accounts', 'Amount'],
          [
            ...g.lines.map((l) => [l.statement, l.gifiCode, String(l.accounts), l.amount]),
            ...g.unmapped.map((u) => [u.statement, 'UNMAPPED', `${u.code} ${u.name}`, u.amount]),
          ],
        ),
    };
  }
  if (report === 'trial-balance') {
    const tb = buildTrialBalance(rows);
    return {
      body: { ...head, ...tb },
      csv: () =>
        reportToCsv(
          'Trial balance',
          { ...meta, from: q.to, to: q.to },
          ['Code', 'Account', 'Debit', 'Credit'],
          [
            ...tb.lines.map((l) => [l.code, l.name, l.debit, l.credit]),
            ['', 'Total', tb.totalDebit, tb.totalCredit],
          ],
        ),
    };
  }
  if (report === 'profit-and-loss') {
    const pl = buildProfitAndLoss(rows);
    return {
      body: { ...head, ...pl },
      csv: () =>
        reportToCsv(
          'Profit and loss',
          meta,
          ['Section', 'Code', 'Account', 'Amount'],
          [
            ...pl.revenue.lines.map((l) => ['Revenue', l.code, l.name, l.amount]),
            ['Revenue', '', 'Total revenue', pl.revenue.total],
            ...pl.expenses.lines.map((l) => ['Expenses', l.code, l.name, l.amount]),
            ['Expenses', '', 'Total expenses', pl.expenses.total],
            ['', '', 'Net income', pl.netIncome],
          ],
        ),
    };
  }
  const bs = buildBalanceSheet(rows);
  return {
    body: { ...head, ...bs },
    csv: () =>
      reportToCsv(
        'Balance sheet',
        { ...meta, from: q.to, to: q.to },
        ['Section', 'Code', 'Account', 'Amount'],
        [
          ...bs.assets.lines.map((l) => ['Assets', l.code, l.name, l.amount]),
          ['Assets', '', 'Total assets', bs.totalAssets],
          ...bs.liabilities.lines.map((l) => ['Liabilities', l.code, l.name, l.amount]),
          ['Liabilities', '', 'Total liabilities', bs.liabilities.total],
          ...bs.equity.lines.map((l) => ['Equity', l.code, l.name, l.amount]),
          ['Equity', '', 'Earnings of years not yet closed', bs.unclosedEarnings],
          ['', '', 'Total liabilities and equity', bs.totalLiabilitiesAndEquity],
        ],
      ),
  };
}
