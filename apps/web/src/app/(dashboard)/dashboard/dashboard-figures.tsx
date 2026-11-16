'use client';

import * as React from 'react';
import Link from 'next/link';
import { LineChart } from 'lucide-react';
import type { Dashboard } from '@northledger/domain/reporting';
import { LoadState } from '@/components/data/state';
import { Money } from '@/components/financial/money';
import { Alert } from '@/components/ui/alert';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { useApi } from '@/lib/use-api';
import { useCorporation } from '../use-corporation';

interface FiscalPeriod {
  fiscalYearId: string;
  yearStart: string;
  yearEnd: string;
  yearStatus: string;
}

/**
 * The dashboard figures. Every number is produced by the same builders as the reports (buildDashboard calls
 * buildProfitAndLoss, buildAging and the rest); nothing here adds or averages anything.
 */
export function DashboardFigures() {
  const corp = useCorporation();
  const canRead = !!corp && corp.can('report.read');
  const periods = useApi<{ items: FiscalPeriod[] }>(
    corp && canRead ? corp.path('/fiscal-periods') : null,
  );
  const year = React.useMemo(() => {
    const items = periods.data?.items ?? [];
    const today = new Date().toISOString().slice(0, 10);
    return (
      items.find((p) => p.yearStart <= today && today <= p.yearEnd) ??
      items.find((p) => p.yearStatus === 'open') ??
      items[0]
    );
  }, [periods.data]);
  const to = year
    ? new Date().toISOString().slice(0, 10) < year.yearEnd
      ? new Date().toISOString().slice(0, 10)
      : year.yearEnd
    : '';
  const data = useApi<Dashboard>(
    corp && canRead && year
      ? corp.path(`/reports/dashboard?from=${year.yearStart}&to=${to}`)
      : null,
  );
  if (!corp) return null;
  if (!canRead) {
    return (
      <EmptyState
        icon={<LineChart aria-hidden />}
        title="Figures are for Owners, Admins, Bookkeepers and Accountants"
        description="Your role does not include the financial reports."
      />
    );
  }
  return (
    <LoadState
      loading={periods.loading || data.loading}
      error={periods.error ?? data.error}
      hasData={!!data.data}
      onRetry={() => {
        periods.reload();
        data.reload();
      }}
    >
      {data.data ? <Figures d={data.data} /> : <NoYear />}
    </LoadState>
  );
}

function NoYear() {
  return (
    <EmptyState
      icon={<LineChart aria-hidden />}
      title="No fiscal year yet"
      description="Finish the guided setup so NorthLedger knows your fiscal year. No sample numbers are shown."
    />
  );
}

function Stat({
  label,
  hint,
  children,
}: {
  label: string;
  hint: string;
  children: React.ReactNode;
}) {
  return (
    <Card>
      <CardHeader>
        <CardDescription>{label}</CardDescription>
        <CardTitle className="num text-2xl">{children}</CardTitle>
      </CardHeader>
      <CardContent className="text-xs text-muted-foreground">{hint}</CardContent>
    </Card>
  );
}

function Figures({ d }: { d: Dashboard }) {
  if (!d.hasActivity) {
    return (
      <EmptyState
        icon={<LineChart aria-hidden />}
        title="Nothing to show yet"
        description="The dashboard reads from your posted accounting records, and there are none in this fiscal year. Issue an invoice or post an expense and the figures appear here. No sample numbers are shown."
      />
    );
  }
  const loan = d.shareholderLoanOwedToShareholders;
  return (
    <div className="flex flex-col gap-6">
      {d.insights.length > 0 ? (
        <section aria-label="Things that need attention" className="flex flex-col gap-2">
          {d.insights.map((i) => (
            <Alert key={i.key} tone="warning" role="status">
              {i.message}
            </Alert>
          ))}
        </section>
      ) : null}
      <section
        aria-label={`Figures from ${d.from} to ${d.to}`}
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
      >
        <Stat label="Revenue" hint={`${d.from} to ${d.to}, before GST/HST`}>
          <Money value={d.revenue} />
        </Stat>
        <Stat label="Expenses" hint="Recorded expenses, net of recoverable GST/HST">
          <Money value={d.expenses} />
        </Stat>
        <Stat label="Net income" hint="Revenue less expenses, before any income tax">
          <Money value={d.netIncome} tone="sign" />
        </Stat>
        <Stat label="Bank balances per the books" hint="From your ledger, not your bank statements">
          <Money value={d.bankBalancesPerBooks} />
        </Stat>
        <Stat label="Receivables" hint={`Overdue: ${d.overdueReceivables} CAD, as of today`}>
          <Money value={d.receivables} />
        </Stat>
        <Stat
          label={loan.startsWith('-') ? 'Shareholder owes the corporation' : 'Shareholder loan'}
          hint={
            loan.startsWith('-')
              ? 'A debit balance. Worth discussing with your accountant.'
              : 'Owed to shareholders by the corporation'
          }
        >
          <Money value={loan.startsWith('-') ? loan.slice(1) : loan} />
        </Stat>
      </section>
      <p className="text-sm text-muted-foreground">
        These figures come from the same ledger as the{' '}
        <Link href="/reports" className="underline underline-offset-2">
          reports
        </Link>
        . Accrual basis, Canadian dollars. They are recordkeeping figures, not tax advice.
      </p>
    </div>
  );
}
