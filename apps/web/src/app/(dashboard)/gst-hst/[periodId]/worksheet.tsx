'use client';

import * as React from 'react';
import Link from 'next/link';
import { FormDialog } from '@/components/data/form-dialog';
import {
  FormActions,
  FormError,
  SelectField,
  TextField,
  formValues,
} from '@/components/data/forms';
import { LoadState, PageIntro } from '@/components/data/state';
import { EstimateNotice } from '@/components/finance/estimate-notice';
import { newId, todayIn } from '@/components/finance/status';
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
import type { Worksheet as WorksheetData } from '@northledger/domain/tax';
import { useCorporation } from '../../use-corporation';
import { PAYMENT_STATUS, type PeriodRow } from '../gst-hst';

// The Quick Method table must fit a 375px phone without sideways scrolling: headers wrap and padding tightens.
const QUICK_HEAD = 'whitespace-normal px-2 sm:px-3 sm:whitespace-nowrap align-bottom';
const QUICK_CELL = 'px-2 sm:px-3 align-top';

interface PeriodDetail {
  period: PeriodRow & {
    confirmationNumber: string | null;
    quickRemittance: string | null;
    quickEstimate: string | null;
    remitted: string;
    refunded: string;
  };
  method: 'regular' | 'quick';
  worksheet: WorksheetData;
  source: 'snapshot' | 'live';
  liveDiffers: boolean;
  quickEstimateEnabled: boolean;
}
interface Line {
  entryDate: string;
  description: string | null;
  sourceType: string;
  sourceId: string;
  taxCode: string | null;
  debit: string;
  credit: string;
  accountCode: string;
  accountName: string;
  lateCorrection: boolean;
}
const SOURCE_LABEL: Record<string, string> = {
  invoice: 'Invoice',
  credit_note: 'Credit note',
  expense: 'Expense',
  other_income: 'Other income',
  opening_balance_set: 'Opening balances',
  manual: 'Adjusting entry',
  mileage_reimbursement: 'Mileage',
  invoice_write_off: 'Write-off',
};

function Drill({ periodId, kind }: { periodId: string; kind: 'collected' | 'itc' | 'sales' }) {
  const corp = useCorporation();
  const lines = useApi<{ items: Line[] }>(
    corp ? corp.path(`/gst-hst/periods/${periodId}/lines?kind=${kind}`) : null,
  );
  return (
    <LoadState
      loading={lines.loading}
      error={lines.error}
      hasData={!!lines.data}
      onRetry={lines.reload}
    >
      {lines.data && lines.data.items.length === 0 ? (
        <p className="text-sm text-muted-foreground">No transactions in this period.</p>
      ) : lines.data ? (
        <Table label="Transactions behind this figure">
          <TableHeader>
            <TableRow>
              <TableHead>Date</TableHead>
              <TableHead>Source</TableHead>
              <TableHead>Description</TableHead>
              <TableHead>Account</TableHead>
              <TableHead className="text-right">Debit</TableHead>
              <TableHead className="text-right">Credit</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {lines.data.items.map((l, i) => (
              <TableRow key={`${l.sourceId}-${i}`}>
                <TableCell className="num">{l.entryDate}</TableCell>
                <TableCell>
                  {l.sourceType === 'invoice' ? (
                    <Link className="underline" href={`/invoices/${l.sourceId}`}>
                      Invoice
                    </Link>
                  ) : (
                    (SOURCE_LABEL[l.sourceType] ?? l.sourceType.replace(/_/g, ' '))
                  )}
                  {l.lateCorrection ? (
                    <p className="t-meta">Dated before this period: a correction reported here</p>
                  ) : null}
                </TableCell>
                <TableCell>{l.description ?? ''}</TableCell>
                <TableCell>
                  {l.accountCode} {l.accountName}
                </TableCell>
                <TableCell className="text-right">
                  {Number(l.debit) > 0 ? <Money value={l.debit} /> : ''}
                </TableCell>
                <TableCell className="text-right">
                  {Number(l.credit) > 0 ? <Money value={l.credit} /> : ''}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : null}
    </LoadState>
  );
}

export function Worksheet({ periodId }: { periodId: string }) {
  const corp = useCorporation();
  const data = useApi<PeriodDetail>(corp ? corp.path(`/gst-hst/periods/${periodId}`) : null);
  const payments = useApi<{
    items: {
      id: string;
      periodId: string | null;
      kind: string;
      paymentDate: string;
      amount: string;
      reference: string | null;
    }[];
  }>(corp ? corp.path('/gst-hst/payments') : null);
  const banks = useApi<{
    items: { id: string; name: string; status: string; accountType: string }[];
  }>(corp ? corp.path('/bank-accounts') : null);
  const [dialog, setDialog] = React.useState<'file' | 'pay' | null>(null);
  const [warning, setWarning] = React.useState<string | null>(null);
  const action = useAction();
  if (!corp) return null;
  const canFile = corp.can('gst.file');
  const d = data.data;
  const w = d?.worksheet;
  const mine = (payments.data?.items ?? []).filter((p) => p.periodId === periodId);

  async function file(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = formValues(e.currentTarget);
    const ok = await action.run(() =>
      apiFetch('POST', corp!.path(`/gst-hst/periods/${periodId}/file`), {
        filedOn: v.filedOn,
        confirmationNumber: v.confirmationNumber ?? '',
        reviewed: { taxCollected: w!.taxCollected, itcClaimed: w!.itcClaimed },
        quickRemittance: v.quickRemittance ?? '',
        clientRequestId: newId(),
      }),
    );
    if (ok !== undefined) {
      setDialog(null);
      data.reload();
    }
  }
  async function pay(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = formValues(e.currentTarget);
    const res = await action.run(() =>
      apiFetch<{ warning: string | null }>('POST', corp!.path('/gst-hst/payments'), {
        periodId,
        kind: v.kind,
        paymentDate: v.paymentDate,
        bankAccountId: v.bankAccountId,
        amount: v.amount,
        reference: v.reference ?? '',
        clientRequestId: newId(),
      }),
    );
    if (res) {
      setWarning(res.warning);
      setDialog(null);
      data.reload();
      payments.reload();
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <PageIntro
        title={d ? `GST/HST ${d.period.periodStart} to ${d.period.periodEnd}` : 'GST/HST worksheet'}
        lead={
          <Link
            className="inline-flex min-h-6 items-center text-foreground underline"
            href="/gst-hst"
          >
            Back to GST/HST
          </Link>
        }
        actions={
          d ? (
            <StatusBadge tone={d.period.status === 'filed' ? 'positive' : 'neutral'}>
              {d.period.status === 'filed' ? `Filed ${d.period.filedOn ?? ''}` : 'Not filed'}
            </StatusBadge>
          ) : null
        }
      />
      <LoadState loading={data.loading} error={data.error} hasData={!!d} onRetry={data.reload}>
        {d && w ? (
          <>
            <p className="text-sm">
              Due {d.period.filingDueDate} (confirm: weekends and holidays are not applied) ·{' '}
              {d.method === 'quick' ? 'Quick Method' : 'Regular method'}
            </p>
            {d.source === 'snapshot' ? (
              <Alert tone="info" role="status">
                These are the figures recorded when the return was filed. They do not change.
              </Alert>
            ) : null}
            {d.liveDiffers ? (
              <Alert tone="negative" role="alert">
                The books no longer agree with what was recorded at filing. This should not happen:
                contact support and tell your accountant.
              </Alert>
            ) : null}
            {warning ? (
              <Alert tone="warning" role="status">
                {warning}
              </Alert>
            ) : null}
            <EstimateNotice
              estimate={w.estimate}
              label={d.source === 'snapshot' ? 'Estimate when filed' : 'Estimate'}
              defaultOpen
            />
            {w.lateCorrectionLines > 0 ? (
              <Alert tone="warning" role="status">
                {w.lateCorrectionLines} line(s) in this period are corrections to a transaction
                dated in an earlier, already filed period. They are reported here and should be
                reviewed with your accountant.
              </Alert>
            ) : null}

            <Table label="Worksheet">
              <TableHeader>
                <TableRow>
                  <TableHead>Item</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead>What it is</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                <TableRow>
                  <TableCell>Sales and other revenue</TableCell>
                  <TableCell className="text-right">
                    <Money value={w.salesTotal} />
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    Revenue recorded with a tax code in this period, tax excluded.
                  </TableCell>
                </TableRow>
                <TableRow>
                  <TableCell>GST/HST collected</TableCell>
                  <TableCell className="text-right">
                    <Money value={w.taxCollected} />
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    Tax charged on invoices, less credit notes. A liability to the CRA, not revenue.
                  </TableCell>
                </TableRow>
                <TableRow>
                  <TableCell>Input tax credits claimed</TableCell>
                  <TableCell className="text-right">
                    <Money value={w.itcClaimed} />
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    Tax on expenses that is recorded as input tax credits. A credit, not an expense.
                  </TableCell>
                </TableRow>
                <TableRow>
                  <TableCell>Input tax paid but not claimed</TableCell>
                  <TableCell className="text-right">
                    <Money value={w.restrictedInputTax} />
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    Tax on expenses that was not recorded as a credit: a restricted amount (for
                    example meals), the personal part of an expense, or an operating expense under
                    the Quick Method.
                  </TableCell>
                </TableRow>
                <TableRow>
                  <TableCell className="font-medium">
                    {d.source === 'snapshot'
                      ? 'Net tax as recorded in NorthLedger when filed'
                      : w.method === 'quick'
                        ? 'Net tax (estimate): estimated Quick Method remittance less credits'
                        : 'Net tax (estimate): collected less credits'}
                  </TableCell>
                  <TableCell className="text-right font-medium">
                    {d.source === 'snapshot' && d.period.netTax ? (
                      <Money value={d.period.netTax} />
                    ) : w.estimatedNetTax ? (
                      <Money value={w.estimatedNetTax} />
                    ) : (
                      <span className="t-meta">not available</span>
                    )}
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {d.source === 'snapshot'
                      ? 'What was posted to the books. A negative amount is a refund. Check it against the return you filed.'
                      : 'An estimate. A negative amount is a refund claim. Check it against your return.'}
                  </TableCell>
                </TableRow>
              </TableBody>
            </Table>
            <p className="t-meta">
              The names follow the structure of the CRA return but are not matched to its line
              numbers.
            </p>

            {d.method === 'quick' && !d.quickEstimateEnabled ? (
              <Alert tone="info" role="status">
                Quick Method is in recordkeeping-only mode. NorthLedger shows what you collected and
                your revenue, and records the remittance you enter from your return. It does not
                estimate the remittance, because that calculation has not been validated by a CPA.
              </Alert>
            ) : null}
            {w.quick ? (
              <section className="flex flex-col gap-3" aria-label="Quick Method estimate">
                <h2 className="t-section-title">Quick Method estimate</h2>
                {!w.quick.available ? (
                  <Alert tone="warning" role="status">
                    {w.quick.reason}
                  </Alert>
                ) : null}
                <Table label="Quick Method estimate by tax rate">
                  <TableHeader>
                    <TableRow>
                      <TableHead className={QUICK_HEAD}>Supplies taxed at</TableHead>
                      <TableHead className={`${QUICK_HEAD} text-right`}>
                        Revenue including tax
                      </TableHead>
                      <TableHead className={`${QUICK_HEAD} text-right`}>Rate</TableHead>
                      <TableHead className={`${QUICK_HEAD} text-right`}>Remittance</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {w.quick.groups.map((g) => (
                      <TableRow key={g.taxCode}>
                        <TableCell className={QUICK_CELL}>
                          {g.applicableRate}% ({g.taxCode.split(':')[1]})
                        </TableCell>
                        <TableCell className={`${QUICK_CELL} text-right`}>
                          <Money value={g.taxIncludedBase} />
                        </TableCell>
                        <TableCell className={`${QUICK_CELL} text-right`}>
                          {g.remittancePercent ? `${g.remittancePercent}%` : 'no rate on file'}
                        </TableCell>
                        <TableCell className={`${QUICK_CELL} text-right`}>
                          {g.remittance ? <Money value={g.remittance} /> : ''}
                        </TableCell>
                      </TableRow>
                    ))}
                    <TableRow>
                      <TableCell colSpan={3} className={QUICK_CELL}>
                        Credit on the first part of this fiscal year’s revenue (on{' '}
                        <Money value={w.quick.creditBase} />)
                      </TableCell>
                      <TableCell className={`${QUICK_CELL} text-right`}>
                        −<Money value={w.quick.credit} />
                      </TableCell>
                    </TableRow>
                    <TableRow>
                      <TableCell colSpan={3} className={`${QUICK_CELL} font-medium`}>
                        Estimated remittance before credits on capital purchases
                      </TableCell>
                      <TableCell className={`${QUICK_CELL} text-right font-medium`}>
                        {w.quick.estimatedRemittance ? (
                          <Money value={w.quick.estimatedRemittance} />
                        ) : (
                          ''
                        )}
                      </TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
                {d.period.status === 'filed' && d.period.quickRemittance ? (
                  <p className="text-sm">
                    Remittance recorded from your return: <Money value={d.period.quickRemittance} />
                    {d.period.quickEstimate &&
                    d.period.quickEstimate !== d.period.quickRemittance ? (
                      <>
                        {' '}
                        (the estimate at the time was <Money value={d.period.quickEstimate} />: the
                        amount you entered is what was recorded)
                      </>
                    ) : null}
                  </p>
                ) : null}
                <p className="t-meta">
                  No CPA has validated the Quick Method figures. Use the amount from your actual
                  return when you record it.
                </p>
              </section>
            ) : null}

            <h2 className="t-section-title">Transactions behind the figures</h2>
            <Tabs defaultValue="collected">
              <TabsList>
                <TabsTrigger value="collected">Tax collected</TabsTrigger>
                <TabsTrigger value="itc">Credits claimed</TabsTrigger>
                <TabsTrigger value="sales">Sales</TabsTrigger>
              </TabsList>
              <TabsContent value="collected" className="pt-4">
                <Drill periodId={periodId} kind="collected" />
              </TabsContent>
              <TabsContent value="itc" className="pt-4">
                <Drill periodId={periodId} kind="itc" />
              </TabsContent>
              <TabsContent value="sales" className="pt-4">
                <Drill periodId={periodId} kind="sales" />
              </TabsContent>
            </Tabs>

            {d.period.status === 'open' && canFile ? (
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  onClick={() => {
                    action.reset();
                    setDialog('file');
                  }}
                >
                  Record this return as filed
                </Button>
                <span className="t-meta">
                  NorthLedger does not file for you. File on the CRA site first, then record it
                  here.
                </span>
              </div>
            ) : null}

            {d.period.status === 'filed' ? (
              <section className="flex flex-col gap-3" aria-label="Payment">
                <div className="flex flex-wrap items-center gap-3">
                  <h2 className="t-section-title">Payment</h2>
                  <StatusBadge tone={PAYMENT_STATUS[d.period.paymentStatus].tone}>
                    {PAYMENT_STATUS[d.period.paymentStatus].label}
                  </StatusBadge>
                  {canFile && ['owing', 'refund_expected'].includes(d.period.paymentStatus) ? (
                    <Button
                      variant="outline"
                      onClick={() => {
                        action.reset();
                        setDialog('pay');
                      }}
                    >
                      {d.period.paymentStatus === 'owing'
                        ? 'Record a payment'
                        : 'Record the refund received'}
                    </Button>
                  ) : null}
                </div>
                {mine.length > 0 ? (
                  <Table label="Payments for this return">
                    <TableHeader>
                      <TableRow>
                        <TableHead>Date</TableHead>
                        <TableHead>Kind</TableHead>
                        <TableHead className="text-right">Amount</TableHead>
                        <TableHead>Reference</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {mine.map((p) => (
                        <TableRow key={p.id}>
                          <TableCell className="num">{p.paymentDate}</TableCell>
                          <TableCell>
                            {p.kind === 'refund_received' ? 'Refund received' : 'Remittance'}
                          </TableCell>
                          <TableCell className="text-right">
                            <Money value={p.amount} />
                          </TableCell>
                          <TableCell>{p.reference ?? ''}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                ) : null}
              </section>
            ) : null}
          </>
        ) : null}
      </LoadState>

      {dialog === 'file' && d && w ? (
        <FormDialog
          open
          onOpenChange={(o) => !o && setDialog(null)}
          title="Record this return as filed"
          description="This is final. It records the figures above, posts them to the books and locks the months of the period. Later corrections go in the next open period."
        >
          <form onSubmit={file} className="flex flex-col gap-4">
            <FormError message={action.error} />
            <p className="text-sm">
              Collected <Money value={w.taxCollected} />, credits <Money value={w.itcClaimed} />.
            </p>
            <TextField
              name="filedOn"
              label="Date filed *"
              type="date"
              required
              defaultValue={todayIn(corp.timezone)}
              error={action.fields.filedOn}
            />
            <TextField name="confirmationNumber" label="CRA confirmation number" />
            {d.method === 'quick' ? (
              <TextField
                name="quickRemittance"
                label="Quick Method remittance from your return *"
                required
                inputMode="decimal"
                hint={
                  w.quick
                    ? `Enter the amount from your return, before credits on capital purchases. It is not pre-filled: what you type is what is recorded. NorthLedger's estimate is ${w.quick.estimatedRemittance ?? 'not available'}, from rates that no person has verified; a difference is allowed.`
                    : 'Enter the amount from your return, before credits on capital purchases. Nothing is calculated for you: what you type is what is recorded.'
                }
                error={action.fields.quickRemittance}
              />
            ) : null}
            <FormActions
              busy={action.busy}
              submitLabel="Record as filed"
              onCancel={() => setDialog(null)}
            />
          </form>
        </FormDialog>
      ) : null}
      {dialog === 'pay' && d ? (
        <FormDialog
          open
          onOpenChange={(o) => !o && setDialog(null)}
          title={
            d.period.paymentStatus === 'owing'
              ? 'Record a payment to the CRA'
              : 'Record the refund received'
          }
          description="Enter what actually moved. If it differs from the net tax above you will see a warning, and the difference stays on the GST/HST payable account for your accountant."
        >
          <form onSubmit={pay} className="flex flex-col gap-4">
            <FormError message={action.error} />
            <input
              type="hidden"
              name="kind"
              value={d.period.paymentStatus === 'owing' ? 'remittance' : 'refund_received'}
            />
            <TextField
              name="paymentDate"
              label="Date *"
              type="date"
              required
              defaultValue={todayIn(corp.timezone)}
              error={action.fields.paymentDate}
            />
            <SelectField
              name="bankAccountId"
              label="Bank account *"
              required
              placeholder="Choose an account"
              options={(banks.data?.items ?? [])
                .filter(
                  (b) =>
                    b.status === 'active' &&
                    !['credit_card', 'line_of_credit'].includes(b.accountType),
                )
                .map((b) => ({ value: b.id, label: b.name }))}
            />
            <TextField
              name="amount"
              label="Amount *"
              required
              inputMode="decimal"
              error={action.fields.amount}
            />
            <TextField name="reference" label="Reference" />
            <FormActions busy={action.busy} submitLabel="Record" onCancel={() => setDialog(null)} />
          </form>
        </FormDialog>
      ) : null}
    </div>
  );
}
