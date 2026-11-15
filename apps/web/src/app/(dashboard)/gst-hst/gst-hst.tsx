'use client';

import Link from 'next/link';
import { Percent } from 'lucide-react';
import { LoadState, PageIntro } from '@/components/data/state';
import { EstimateNotice } from '@/components/finance/estimate-notice';
import { Money } from '@/components/financial/money';
import { Alert } from '@/components/ui/alert';
import { StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { apiFetch } from '@/lib/api-fetch';
import { useAction, useApi } from '@/lib/use-api';
import type { ThresholdAdvisory } from '@northledger/domain/tax';
import { useCorporation } from '../use-corporation';

export interface PeriodRow {
  id: string;
  periodStart: string;
  periodEnd: string;
  frequency: string;
  filingDueDate: string;
  method: string | null;
  status: 'open' | 'filed';
  filedOn: string | null;
  taxCollected: string | null;
  itcClaimed: string | null;
  netTax: string | null;
  paymentStatus: 'not_filed' | 'nil' | 'paid' | 'refunded' | 'owing' | 'refund_expected';
}
export const PAYMENT_STATUS = {
  not_filed: { label: 'Not filed', tone: 'neutral' },
  nil: { label: 'Nil return', tone: 'neutral' },
  paid: { label: 'Paid', tone: 'positive' },
  refunded: { label: 'Refund received', tone: 'positive' },
  owing: { label: 'Owing', tone: 'warning' },
  refund_expected: { label: 'Refund expected', tone: 'info' },
} as const;

export function GstHst() {
  const corp = useCorporation();
  const periods = useApi<{
    items: PeriodRow[];
    registrations: { registered: boolean; filingFrequency: string | null; effectiveFrom: string }[];
    notice: string;
  }>(corp ? corp.path('/gst-hst/periods') : null);
  const adv = useApi<{
    smallSupplier: ThresholdAdvisory | null;
    quickMethodLimit: ThresholdAdvisory | null;
  }>(corp ? corp.path('/gst-hst/advisories') : null);
  const action = useAction();
  if (!corp) return null;
  const registered = periods.data?.registrations.some((r) => r.registered) ?? false;
  const canPrepare = corp.can('gst.prepare');

  async function generate() {
    const ok = await action.run(() =>
      apiFetch('POST', corp!.path('/gst-hst/periods/generate'), {}),
    );
    if (ok !== undefined) periods.reload();
  }

  return (
    <div className="flex flex-col gap-6">
      <PageIntro
        title="GST/HST"
        lead="Each reporting period has a worksheet built from your books, with every figure traceable to the transactions behind it. Recording a return as filed locks the period. NorthLedger never files for you."
        actions={
          canPrepare && registered ? (
            <Button variant="outline" onClick={generate} disabled={action.busy}>
              {action.busy ? 'Working…' : 'Generate reporting periods'}
            </Button>
          ) : null
        }
      />
      {action.error ? (
        <Alert tone="negative" role="alert">
          {action.error}
        </Alert>
      ) : null}
      <Alert tone="warning" role="status">
        {periods.data?.notice ??
          'Due dates are worked out from your filing frequency. Weekends and holidays are not applied: confirm each date with the CRA.'}
      </Alert>
      {adv.data?.smallSupplier && adv.data.smallSupplier.level === 'notice' ? (
        <section className="flex flex-col gap-2" aria-label="Small supplier advisory">
          <Alert tone="info" role="status">
            {adv.data.smallSupplier.message}
          </Alert>
          <EstimateNotice estimate={adv.data.smallSupplier.estimate} />
        </section>
      ) : null}
      {adv.data?.quickMethodLimit && adv.data.quickMethodLimit.level === 'notice' ? (
        <section className="flex flex-col gap-2" aria-label="Quick Method advisory">
          <Alert tone="info" role="status">
            {adv.data.quickMethodLimit.message}
          </Alert>
          <EstimateNotice estimate={adv.data.quickMethodLimit.estimate} />
        </section>
      ) : null}
      <LoadState
        loading={periods.loading}
        error={periods.error}
        hasData={!!periods.data}
        onRetry={periods.reload}
      >
        {periods.data && !registered ? (
          <EmptyState
            icon={<Percent aria-hidden />}
            title="This corporation is not registered for GST/HST"
            description="Add the registration and its filing frequency in Corporation settings. Until then no tax is charged and there are no periods to report."
          />
        ) : periods.data && periods.data.items.length === 0 ? (
          <EmptyState
            icon={<Percent aria-hidden />}
            title="No reporting periods yet"
            description="Periods appear when a taxable transaction is recorded, or you can generate them from your registration."
          />
        ) : periods.data ? (
          <Table label="GST/HST reporting periods">
            <TableHeader>
              <TableRow>
                <TableHead>Period</TableHead>
                <TableHead>Due (confirm)</TableHead>
                <TableHead>Return</TableHead>
                <TableHead className="text-right">Collected</TableHead>
                <TableHead className="text-right">Credits</TableHead>
                <TableHead className="text-right">Net tax</TableHead>
                <TableHead>Payment</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {periods.data.items.map((p) => (
                <TableRow key={p.id}>
                  <TableCell>
                    <Link className="underline" href={`/gst-hst/${p.id}`}>
                      {p.periodStart} to {p.periodEnd}
                    </Link>
                  </TableCell>
                  <TableCell className="num">{p.filingDueDate}</TableCell>
                  <TableCell>
                    <StatusBadge tone={p.status === 'filed' ? 'positive' : 'neutral'}>
                      {p.status === 'filed' ? `Filed ${p.filedOn ?? ''}` : 'Not filed'}
                    </StatusBadge>
                  </TableCell>
                  <TableCell className="text-right">
                    {p.taxCollected ? (
                      <Money value={p.taxCollected} />
                    ) : (
                      <span className="t-meta">see worksheet</span>
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    {p.itcClaimed ? <Money value={p.itcClaimed} /> : ''}
                  </TableCell>
                  <TableCell className="text-right">
                    {p.netTax ? <Money value={p.netTax} /> : ''}
                  </TableCell>
                  <TableCell>
                    {p.status === 'filed' ? (
                      <StatusBadge tone={PAYMENT_STATUS[p.paymentStatus].tone}>
                        {PAYMENT_STATUS[p.paymentStatus].label}
                      </StatusBadge>
                    ) : (
                      ''
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : null}
      </LoadState>
    </div>
  );
}
