'use client';

import * as React from 'react';
import { FormDialog } from '@/components/data/form-dialog';
import { AreaField, FormActions, FormError, formValues } from '@/components/data/forms';
import { LoadState, PageIntro } from '@/components/data/state';
import { Money } from '@/components/financial/money';
import { Alert } from '@/components/ui/alert';
import { StatusBadge } from '@/components/ui/badge';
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
import { apiFetch } from '@/lib/api-fetch';
import { useAction, useApi } from '@/lib/use-api';
import { useCorporation } from '../use-corporation';
import { Advisories } from './advisories';

interface FiscalPeriod {
  id: string;
  fiscalYearId: string;
  yearStart: string;
  yearEnd: string;
  yearStatus: string;
  periodStart: string;
  periodEnd: string;
  status: 'open' | 'locked';
  lockSource: string | null;
  lockedAt: string | null;
  lockReason: string | null;
}
interface Checklist {
  fiscalYearId: string;
  startDate: string;
  endDate: string;
  status: string;
  openPeriods: number;
  notice: string;
  items: {
    key: string;
    label: string;
    status: 'ok' | 'attention' | 'not_available' | 'manual';
    count?: number;
    amount?: string;
    detail: string;
    balances?: { shareholder_id: string; name: string; balance_owed_to_shareholder: string }[];
  }[];
}
interface History {
  items: {
    id: string;
    periodStart: string;
    periodEnd: string;
    action: string;
    source: string;
    reason: string | null;
    occurredAt: string;
  }[];
}

const CHECK_TONE = {
  ok: 'positive',
  attention: 'warning',
  not_available: 'neutral',
  manual: 'info',
} as const;
const CHECK_LABEL = {
  ok: 'Nothing to do',
  attention: 'Needs attention',
  not_available: 'Not available',
  manual: 'Review yourself',
} as const;
const SOURCE: Record<string, string> = {
  gst_hst_filed: 'GST/HST return filed',
  manual: 'Locked by hand',
  year_close: 'Year-end close',
};

export function YearEnd() {
  const corp = useCorporation();
  const periods = useApi<{ items: FiscalPeriod[] }>(corp ? corp.path('/fiscal-periods') : null);
  const canHistory = !!corp && corp.can('report.read');
  const history = useApi<History>(corp && canHistory ? corp.path('/fiscal-periods/history') : null);
  const years = React.useMemo(() => {
    const m = new Map<string, { id: string; start: string; end: string; status: string }>();
    for (const p of periods.data?.items ?? [])
      m.set(p.fiscalYearId, {
        id: p.fiscalYearId,
        start: p.yearStart,
        end: p.yearEnd,
        status: p.yearStatus,
      });
    return [...m.values()].sort((a, b) => (a.start < b.start ? -1 : 1));
  }, [periods.data]);
  const [yearId, setYearId] = React.useState('');
  const currentYear =
    years.find((y) => y.id === yearId) ?? years.find((y) => y.status === 'open') ?? years[0];
  const checklist = useApi<Checklist>(
    corp && canHistory && currentYear ? corp.path(`/year-end/${currentYear.id}`) : null,
  );
  const [dialog, setDialog] = React.useState<{
    kind: 'lock' | 'unlock';
    period: FiscalPeriod;
  } | null>(null);
  const action = useAction();
  if (!corp) return null;
  const canLock = corp.can('period.lock');
  const canUnlock = corp.can('period.unlock');

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = formValues(e.currentTarget);
    const d = dialog!;
    const ok = await action.run(() =>
      apiFetch('POST', corp!.path(`/fiscal-periods/${d.period.id}/${d.kind}`), {
        reason: v.reason ?? '',
      }),
    );
    if (ok) {
      setDialog(null);
      periods.reload();
      history.reload();
    }
  }
  const yearPeriods = (periods.data?.items ?? [])
    .filter((p) => p.fiscalYearId === currentYear?.id)
    .sort((a, b) => (a.periodStart < b.periodStart ? -1 : 1));

  return (
    <div className="flex flex-col gap-6">
      <PageIntro
        title="Periods and year end"
        lead="Lock a month when its books are settled, and work through the year-end checklist before you send the year to your accountant. Locking is a safeguard, not a filing."
      />
      <Advisories />
      <Tabs defaultValue="periods">
        <TabsList>
          <TabsTrigger value="periods">Periods</TabsTrigger>
          {canHistory ? <TabsTrigger value="checklist">Year-end checklist</TabsTrigger> : null}
          {canHistory ? <TabsTrigger value="history">Lock history</TabsTrigger> : null}
        </TabsList>

        <TabsContent value="periods" className="flex flex-col gap-4 pt-4">
          {years.length > 1 ? (
            <label className="flex items-center gap-2 text-sm">
              Fiscal year
              <select
                className="h-9 rounded-md border border-border bg-background px-2"
                value={currentYear?.id ?? ''}
                onChange={(e) => setYearId(e.target.value)}
              >
                {years.map((y) => (
                  <option key={y.id} value={y.id}>
                    {y.start} to {y.end}
                    {y.status === 'closed' ? ' (closed)' : ''}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <LoadState
            loading={periods.loading}
            error={periods.error}
            hasData={!!periods.data}
            onRetry={periods.reload}
          >
            <Table label="Months of the fiscal year">
              <TableHeader>
                <TableRow>
                  <TableHead>Month</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Why it is locked</TableHead>
                  <TableHead>
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {yearPeriods.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell className="num">
                      {p.periodStart} to {p.periodEnd}
                    </TableCell>
                    <TableCell>
                      <StatusBadge tone={p.status === 'locked' ? 'info' : 'neutral'}>
                        {p.status === 'locked' ? 'Locked' : 'Open'}
                      </StatusBadge>
                    </TableCell>
                    <TableCell>
                      {p.status === 'locked' ? (
                        <>
                          {SOURCE[p.lockSource ?? ''] ?? 'Locked'}
                          {p.lockReason ? <span className="t-meta"> · {p.lockReason}</span> : null}
                        </>
                      ) : null}
                    </TableCell>
                    <TableCell className="text-right">
                      {p.status === 'open' && canLock ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            action.reset();
                            setDialog({ kind: 'lock', period: p });
                          }}
                        >
                          Lock
                        </Button>
                      ) : null}
                      {p.status === 'locked' && canUnlock && p.yearStatus !== 'closed' ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            action.reset();
                            setDialog({ kind: 'unlock', period: p });
                          }}
                        >
                          Unlock
                        </Button>
                      ) : null}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <p className="t-meta">
              A locked month accepts no posting, edit, void or deletion by anyone. Corrections go in
              an open month. Owners and Accountants can lock and unlock; every change is recorded
              with the reason.
            </p>
          </LoadState>
        </TabsContent>

        {canHistory ? (
          <TabsContent value="checklist" className="flex flex-col gap-4 pt-4">
            <LoadState
              loading={checklist.loading}
              error={checklist.error}
              hasData={!!checklist.data}
              onRetry={checklist.reload}
            >
              {checklist.data ? (
                <>
                  <Alert tone="info" role="status">
                    {checklist.data.notice}
                  </Alert>
                  <ul className="flex flex-col gap-3">
                    {checklist.data.items.map((i) => (
                      <li key={i.key} className="rounded-md border border-border p-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusBadge tone={CHECK_TONE[i.status]}>
                            {CHECK_LABEL[i.status]}
                          </StatusBadge>
                          <span className="font-medium">{i.label}</span>
                          {typeof i.count === 'number' && i.status !== 'not_available' ? (
                            <span className="text-muted-foreground">({i.count})</span>
                          ) : null}
                          {i.amount ? <Money value={i.amount} /> : null}
                        </div>
                        <p className="mt-1 text-sm text-muted-foreground">{i.detail}</p>
                        {i.balances && i.balances.length > 0 ? (
                          <ul className="mt-1 list-disc pl-5 text-sm">
                            {i.balances.map((b) => (
                              <li key={b.shareholder_id}>
                                {b.name}: <Money value={b.balance_owed_to_shareholder} />{' '}
                                {b.balance_owed_to_shareholder.startsWith('-')
                                  ? '(owes the corporation)'
                                  : '(owed to the shareholder)'}
                              </li>
                            ))}
                          </ul>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                  <p className="t-meta">
                    {checklist.data.openPeriods} month(s) of this fiscal year are still open.
                    Closing the year is a separate step that is not built here.
                  </p>
                </>
              ) : null}
            </LoadState>
          </TabsContent>
        ) : null}

        {canHistory ? (
          <TabsContent value="history" className="pt-4">
            <LoadState
              loading={history.loading}
              error={history.error}
              hasData={!!history.data}
              onRetry={history.reload}
            >
              {history.data && history.data.items.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No month has been locked or unlocked yet.
                </p>
              ) : history.data ? (
                <Table label="Lock history">
                  <TableHeader>
                    <TableRow>
                      <TableHead>When</TableHead>
                      <TableHead>Month</TableHead>
                      <TableHead>Change</TableHead>
                      <TableHead>Reason</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {history.data.items.map((h) => (
                      <TableRow key={h.id}>
                        <TableCell className="num">
                          {h.occurredAt.slice(0, 16).replace('T', ' ')}
                        </TableCell>
                        <TableCell className="num">
                          {h.periodStart} to {h.periodEnd}
                        </TableCell>
                        <TableCell>
                          {h.action} ({SOURCE[h.source] ?? h.source})
                        </TableCell>
                        <TableCell>{h.reason ?? ''}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : null}
            </LoadState>
          </TabsContent>
        ) : null}
      </Tabs>

      {dialog ? (
        <FormDialog
          open
          onOpenChange={(o) => !o && setDialog(null)}
          title={dialog.kind === 'lock' ? 'Lock this month' : 'Unlock this month'}
          description={
            dialog.kind === 'lock'
              ? `${dialog.period.periodStart} to ${dialog.period.periodEnd}. Nothing dated in it can then be posted, edited, voided or deleted.`
              : `${dialog.period.periodStart} to ${dialog.period.periodEnd}. Unlocking does not change what was filed with the CRA. Tax effects of a correction are reported in the next open GST/HST period. Take advice from a certified CPA.`
          }
        >
          <form onSubmit={submit} className="flex flex-col gap-4">
            <FormError message={action.error} />
            <AreaField
              name="reason"
              label={dialog.kind === 'unlock' ? 'Reason *' : 'Reason (optional)'}
              required={dialog.kind === 'unlock'}
              hint={
                dialog.kind === 'unlock'
                  ? 'At least 5 characters. It is kept in the history.'
                  : undefined
              }
            />
            <FormActions
              busy={action.busy}
              submitLabel={dialog.kind === 'lock' ? 'Lock the month' : 'Unlock the month'}
              onCancel={() => setDialog(null)}
            />
          </form>
        </FormDialog>
      ) : null}
    </div>
  );
}
