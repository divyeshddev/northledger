'use client';

import * as React from 'react';
import { Download } from 'lucide-react';
import type {
  AgingReport,
  BalanceSheet,
  GifiSummary,
  MonthlyProfitAndLoss,
  ProfitAndLoss,
  StatementSection,
  TrialBalance,
} from '@northledger/domain/reporting';
import { LoadState, PageIntro } from '@/components/data/state';
import { Money } from '@/components/financial/money';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useApi } from '@/lib/use-api';
import { useCorporation } from '../use-corporation';

interface FiscalPeriod {
  fiscalYearId: string;
  yearStart: string;
  yearEnd: string;
  yearStatus: string;
}
interface GeneralLedger {
  code: string;
  name: string;
  openingNet: string;
  lineCount: number;
  truncated: boolean;
  lines: {
    entryId: string;
    lineNo: number;
    entryDate: string;
    description: string | null;
    memo: string | null;
    kind: string;
    sourceType: string;
    debit: string;
    credit: string;
  }[];
}
type ReportKey =
  | 'profit-and-loss'
  | 'balance-sheet'
  | 'trial-balance'
  | 'general-ledger'
  | 'ar-aging'
  | 'gifi-summary'
  | 'monthly-pl';

const NOTE =
  'Accrual basis, Canadian dollars, from the posted ledger. A recordkeeping report: it is not a tax return and no CPA has validated it. Review it with your accountant.';

function camel<T>(v: unknown): T {
  // The API already returns camelCase; this exists only to keep the cast in one place.
  return v as T;
}

export function Reports() {
  const corp = useCorporation();
  const periods = useApi<{ items: FiscalPeriod[] }>(corp ? corp.path('/fiscal-periods') : null);
  const years = React.useMemo(() => {
    const m = new Map<string, FiscalPeriod>();
    for (const p of periods.data?.items ?? []) m.set(p.fiscalYearId, p);
    return [...m.values()].sort((a, b) => (a.yearStart < b.yearStart ? 1 : -1));
  }, [periods.data]);
  const [yearId, setYearId] = React.useState('');
  const year = years.find((y) => y.fiscalYearId === yearId) ?? years[0];
  const [tab, setTab] = React.useState<ReportKey>('profit-and-loss');
  const [from, setFrom] = React.useState('');
  const [to, setTo] = React.useState('');
  const effFrom = from || year?.yearStart || '';
  const effTo = to || year?.yearEnd || '';
  const valid =
    /^\d{4}-\d{2}-\d{2}$/.test(effFrom) && /^\d{4}-\d{2}-\d{2}$/.test(effTo) && effTo >= effFrom;
  const accounts = useApi<{ items: { id: string; code: string; name: string }[] }>(
    corp && tab === 'general-ledger' ? corp.path('/accounts') : null,
  );
  const [accountId, setAccountId] = React.useState('');
  const query = `?from=${effFrom}&to=${effTo}`;
  const path =
    corp && valid
      ? tab === 'general-ledger'
        ? accountId
          ? corp.path(`/reports/general-ledger${query}&accountId=${accountId}`)
          : null
        : corp.path(`/reports/${tab}${query}`)
      : null;
  const report = useApi<unknown>(path);
  if (!corp) return null;
  const canExport = corp.can('export.create');
  const csvHref = path ? `/api/v1${path}&format=csv` : null;

  return (
    <div className="flex flex-col gap-6">
      <PageIntro
        title="Reports"
        lead="Profit and loss, balance sheet, trial balance, general ledger and receivables aging. Every figure is read from the same posted ledger as the dashboard."
      />
      <Alert tone="info" role="status">
        {NOTE}
      </Alert>
      <div className="flex flex-wrap items-end gap-4">
        <label className="flex flex-col gap-1 text-sm">
          Fiscal year
          <select
            className="h-9 rounded-md border border-border bg-background px-2"
            value={year?.fiscalYearId ?? ''}
            onChange={(e) => {
              setYearId(e.target.value);
              setFrom('');
              setTo('');
            }}
          >
            {years.map((y) => (
              <option key={y.fiscalYearId} value={y.fiscalYearId}>
                {y.yearStart} to {y.yearEnd}
                {y.yearStatus === 'closed' ? ' (closed)' : ''}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          From
          <input
            type="date"
            className="h-9 rounded-md border border-border bg-background px-2"
            value={effFrom}
            onChange={(e) => setFrom(e.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          To (as at)
          <input
            type="date"
            className="h-9 rounded-md border border-border bg-background px-2"
            value={effTo}
            onChange={(e) => setTo(e.target.value)}
          />
        </label>
        {canExport && csvHref ? (
          <Button asChild variant="outline" size="sm">
            <a href={csvHref} download>
              <Download aria-hidden /> Download CSV
            </a>
          </Button>
        ) : null}
      </div>
      {!valid && effFrom ? (
        <Alert tone="warning" role="status">
          The period must end on or after its start.
        </Alert>
      ) : null}
      <Tabs value={tab} onValueChange={(v) => setTab(v as ReportKey)}>
        <TabsList className="flex-wrap gap-x-5">
          <TabsTrigger value="profit-and-loss">Profit and loss</TabsTrigger>
          <TabsTrigger value="balance-sheet">Balance sheet</TabsTrigger>
          <TabsTrigger value="trial-balance">Trial balance</TabsTrigger>
          <TabsTrigger value="general-ledger">General ledger</TabsTrigger>
          <TabsTrigger value="ar-aging">Receivables aging</TabsTrigger>
          <TabsTrigger value="monthly-pl">By month</TabsTrigger>
          <TabsTrigger value="gifi-summary">GIFI summary</TabsTrigger>
        </TabsList>
        <TabsContent value={tab} className="flex flex-col gap-4 pt-4">
          {tab === 'general-ledger' ? (
            <label className="flex max-w-sm flex-col gap-1 text-sm">
              Account
              <select
                className="h-9 rounded-md border border-border bg-background px-2"
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
              >
                <option value="">Choose an account</option>
                {(accounts.data?.items ?? []).map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.code} {a.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {path ? (
            <LoadState
              loading={report.loading}
              error={report.error}
              hasData={!!report.data}
              onRetry={report.reload}
            >
              {report.data ? <ReportBody tab={tab} data={report.data} /> : null}
            </LoadState>
          ) : tab === 'general-ledger' ? (
            <p className="text-sm text-muted-foreground">Choose an account to see its lines.</p>
          ) : null}
        </TabsContent>
      </Tabs>
    </div>
  );
}

function ReportBody({ tab, data }: { tab: ReportKey; data: unknown }) {
  switch (tab) {
    case 'profit-and-loss':
      return <ProfitLoss d={camel<ProfitAndLoss>(data)} />;
    case 'balance-sheet':
      return <BalanceSheetView d={camel<BalanceSheet>(data)} />;
    case 'trial-balance':
      return <TrialBalanceView d={camel<TrialBalance>(data)} />;
    case 'general-ledger':
      return <GeneralLedgerView d={camel<GeneralLedger>(data)} />;
    case 'ar-aging':
      return <AgingView d={camel<AgingReport>(data)} />;
    case 'monthly-pl':
      return <MonthlyView d={camel<MonthlyProfitAndLoss>(data)} />;
    case 'gifi-summary':
      return <GifiView d={camel<GifiSummary>(data)} />;
  }
}

function SectionRows({ s }: { s: StatementSection }) {
  return (
    <>
      <TableRow>
        <TableHead colSpan={3} scope="colgroup">
          {s.title}
        </TableHead>
      </TableRow>
      {s.lines.map((l) => (
        <TableRow key={l.accountId}>
          <TableCell className="num">{l.code}</TableCell>
          <TableCell>{l.name}</TableCell>
          <TableCell className="text-right">
            <Money value={l.amount} />
          </TableCell>
        </TableRow>
      ))}
      <TableRow>
        <TableCell colSpan={2} className="font-medium">
          Total {s.title.toLowerCase()}
        </TableCell>
        <TableCell className="text-right font-medium">
          <Money value={s.total} />
        </TableCell>
      </TableRow>
    </>
  );
}
const STATEMENT_HEAD = (
  <TableHeader>
    <TableRow>
      <TableHead>Code</TableHead>
      <TableHead>Account</TableHead>
      <TableHead className="text-right">Amount</TableHead>
    </TableRow>
  </TableHeader>
);

function Empty() {
  return (
    <p className="text-sm text-muted-foreground">
      Nothing has been posted in this period. Figures appear here once invoices, expenses and other
      entries are posted; no sample numbers are shown.
    </p>
  );
}

function ProfitLoss({ d }: { d: ProfitAndLoss }) {
  if (d.revenue.lines.length === 0 && d.expenses.lines.length === 0) return <Empty />;
  return (
    <Table label="Profit and loss">
      {STATEMENT_HEAD}
      <TableBody>
        <SectionRows s={d.revenue} />
        <SectionRows s={d.expenses} />
        <TableRow>
          <TableCell colSpan={2} className="font-semibold">
            Net income
          </TableCell>
          <TableCell className="text-right font-semibold">
            <Money value={d.netIncome} tone="sign" />
          </TableCell>
        </TableRow>
      </TableBody>
    </Table>
  );
}

function BalanceSheetView({ d }: { d: BalanceSheet }) {
  if (
    d.assets.lines.length === 0 &&
    d.liabilities.lines.length === 0 &&
    d.equity.lines.length === 0
  )
    return <Empty />;
  return (
    <div className="flex flex-col gap-3">
      {!d.balanced ? (
        <Alert tone="negative" role="alert">
          This balance sheet does not balance. That should not happen: contact support.
        </Alert>
      ) : null}
      <Table label="Balance sheet">
        {STATEMENT_HEAD}
        <TableBody>
          <SectionRows s={d.assets} />
          <SectionRows s={d.liabilities} />
          <SectionRows s={d.equity} />
          <TableRow>
            <TableCell colSpan={2}>Earnings of years not yet closed</TableCell>
            <TableCell className="text-right">
              <Money value={d.unclosedEarnings} />
            </TableCell>
          </TableRow>
          <TableRow>
            <TableCell colSpan={2} className="font-semibold">
              Total liabilities and equity
            </TableCell>
            <TableCell className="text-right font-semibold">
              <Money value={d.totalLiabilitiesAndEquity} />
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </div>
  );
}

function MonthlyView({ d }: { d: MonthlyProfitAndLoss }) {
  if (d.months.length === 0) return <Empty />;
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">
        Revenue and expenses by calendar month, read from the ledger. Months with nothing posted are
        not listed. If the period does not start or end on a month boundary, the first and last
        months cover only part of the month. Closing entries are excluded.
      </p>
      <Table label="Revenue and expenses by month">
        <TableHeader>
          <TableRow>
            <TableHead>Month</TableHead>
            <TableHead className="text-right">Revenue</TableHead>
            <TableHead className="text-right">Expenses</TableHead>
            <TableHead className="text-right">Net income</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {d.months.map((m) => (
            <TableRow key={m.month}>
              <TableHead scope="row" className="num">
                {m.month.slice(0, 7)}
              </TableHead>
              <TableCell className="text-right">
                <Money value={m.revenue} />
              </TableCell>
              <TableCell className="text-right">
                <Money value={m.expenses} />
              </TableCell>
              <TableCell className="text-right">
                <Money value={m.netIncome} />
              </TableCell>
            </TableRow>
          ))}
          <TableRow>
            <TableHead scope="row" className="font-medium">
              Total
            </TableHead>
            <TableCell className="text-right font-medium">
              <Money value={d.totalRevenue} />
            </TableCell>
            <TableCell className="text-right font-medium">
              <Money value={d.totalExpenses} />
            </TableCell>
            <TableCell className="text-right font-medium">
              <Money value={d.totalNetIncome} />
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </div>
  );
}

function GifiView({ d }: { d: GifiSummary }) {
  if (d.lines.length === 0 && d.unmapped.length === 0) return <Empty />;
  const label = (st: string) => (st === 'balance-sheet' ? 'Balance sheet' : 'Income statement');
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">
        Accounts grouped by their GIFI code, as a worksheet for your accountant. It is not a filed
        schedule. Earnings of years not yet closed appear on the balance sheet, not here.
      </p>
      {d.unmapped.length > 0 ? (
        <Alert tone="warning">
          {d.unmapped.length} account(s) with a balance have no GIFI code and are listed below, not
          included in any line. Ask your accountant which code to use.
        </Alert>
      ) : null}
      <Table label="GIFI summary">
        <TableHeader>
          <TableRow>
            <TableHead>Statement</TableHead>
            <TableHead>GIFI code</TableHead>
            <TableHead className="text-right">Accounts</TableHead>
            <TableHead className="text-right">Amount</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {d.lines.map((l) => (
            <TableRow key={`${l.statement}-${l.gifiCode}`}>
              <TableCell>{label(l.statement)}</TableCell>
              <TableCell className="num">{l.gifiCode}</TableCell>
              <TableCell className="num text-right">{l.accounts}</TableCell>
              <TableCell className="text-right">
                <Money value={l.amount} />
              </TableCell>
            </TableRow>
          ))}
          {d.unmapped.map((u) => (
            <TableRow key={`u-${u.code}`}>
              <TableCell>{label(u.statement)}</TableCell>
              <TableCell>No GIFI code</TableCell>
              <TableCell>
                {u.code} {u.name}
              </TableCell>
              <TableCell className="text-right">
                <Money value={u.amount} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function TrialBalanceView({ d }: { d: TrialBalance }) {
  if (d.lines.length === 0) return <Empty />;
  return (
    <div className="flex flex-col gap-3">
      {!d.balanced ? (
        <Alert tone="negative" role="alert">
          Debits and credits differ. That should not happen: contact support.
        </Alert>
      ) : null}
      <Table label="Trial balance">
        <TableHeader>
          <TableRow>
            <TableHead>Code</TableHead>
            <TableHead>Account</TableHead>
            <TableHead className="text-right">Debit</TableHead>
            <TableHead className="text-right">Credit</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {d.lines.map((l) => (
            <TableRow key={l.accountId}>
              <TableCell className="num">{l.code}</TableCell>
              <TableCell>{l.name}</TableCell>
              <TableCell className="text-right">
                <Money value={l.debit} />
              </TableCell>
              <TableCell className="text-right">
                <Money value={l.credit} />
              </TableCell>
            </TableRow>
          ))}
          <TableRow>
            <TableCell colSpan={2} className="font-medium">
              Total
            </TableCell>
            <TableCell className="text-right font-medium">
              <Money value={d.totalDebit} />
            </TableCell>
            <TableCell className="text-right font-medium">
              <Money value={d.totalCredit} />
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </div>
  );
}

function GeneralLedgerView({ d }: { d: GeneralLedger }) {
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm">
        <strong>
          {d.code} {d.name}
        </strong>{' '}
        · opening balance (debit less credit) <Money value={d.openingNet} />
      </p>
      {d.truncated ? (
        <Alert tone="warning" role="status">
          This account has {d.lineCount} lines in the period; the first 2,000 are shown. Narrow the
          period to see the rest.
        </Alert>
      ) : null}
      {d.lines.length === 0 ? (
        <p className="text-sm text-muted-foreground">No lines in this period.</p>
      ) : (
        <Table label="General ledger lines">
          <TableHeader>
            <TableRow>
              <TableHead>Date</TableHead>
              <TableHead>Description</TableHead>
              <TableHead>Source</TableHead>
              <TableHead className="text-right">Debit</TableHead>
              <TableHead className="text-right">Credit</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {d.lines.map((l) => (
              <TableRow key={`${l.entryId}-${l.lineNo}`}>
                <TableCell className="num">{l.entryDate}</TableCell>
                <TableCell>{l.description ?? l.memo ?? ''}</TableCell>
                <TableCell>
                  {l.sourceType.replace(/_/g, ' ')}
                  {l.kind !== 'standard' ? ` (${l.kind})` : ''}
                </TableCell>
                <TableCell className="text-right">
                  <Money value={l.debit} />
                </TableCell>
                <TableCell className="text-right">
                  <Money value={l.credit} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}

const BUCKET_LABEL = {
  current: 'Current',
  days1to30: '1 to 30 days',
  days31to60: '31 to 60 days',
  days61to90: '61 to 90 days',
  over90: 'Over 90 days',
} as const;
function AgingView({ d }: { d: AgingReport }) {
  if (d.items.length === 0)
    return <p className="text-sm text-muted-foreground">No issued invoices have a balance.</p>;
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">
        Aging is as of today ({d.asOf}), from each invoice’s current balance, whatever period is
        chosen above.
      </p>
      <Table label="Receivables aging by bucket">
        <TableHeader>
          <TableRow>
            {Object.values(BUCKET_LABEL).map((l) => (
              <TableHead key={l} className="text-right">
                {l}
              </TableHead>
            ))}
            <TableHead className="text-right">Total</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow>
            {(Object.keys(BUCKET_LABEL) as (keyof typeof BUCKET_LABEL)[]).map((k) => (
              <TableCell key={k} className="text-right">
                <Money value={d.totals[k]} />
              </TableCell>
            ))}
            <TableCell className="text-right font-medium">
              <Money value={d.totals.total} />
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
      <Table label="Outstanding invoices">
        <TableHeader>
          <TableRow>
            <TableHead>Invoice</TableHead>
            <TableHead>Client</TableHead>
            <TableHead>Due</TableHead>
            <TableHead className="text-right">Days overdue</TableHead>
            <TableHead>Bucket</TableHead>
            <TableHead className="text-right">Balance</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {d.items.map((i) => (
            <TableRow key={i.invoiceId}>
              <TableCell>{i.invoiceNumber}</TableCell>
              <TableCell>{i.clientName}</TableCell>
              <TableCell className="num">{i.dueDate ?? i.issueDate}</TableCell>
              <TableCell className="text-right num">{Math.max(i.daysOverdue, 0)}</TableCell>
              <TableCell>{BUCKET_LABEL[i.bucket]}</TableCell>
              <TableCell className="text-right">
                <Money value={i.balance} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
