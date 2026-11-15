'use client';

import * as React from 'react';
import { Banknote } from 'lucide-react';
import { FormDialog } from '@/components/data/form-dialog';
import {
  AreaField,
  FormActions,
  FormError,
  SelectField,
  TextField,
  formValues,
} from '@/components/data/forms';
import { LoadState, PageIntro } from '@/components/data/state';
import {
  REFUND_METHODS,
  RefundDialog,
  type RefundTarget,
} from '@/components/finance/refund-dialog';
import { newId, todayIn } from '@/components/finance/status';
import { Money } from '@/components/financial/money';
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
import { useCorporation } from '../use-corporation';

interface Payment {
  id: string;
  clientId: string;
  paymentDate: string;
  amount: string;
  method: string;
  reference: string | null;
  unapplied: string;
  voidedAt: string | null;
  voidReason: string | null;
}
interface Refund {
  id: string;
  paymentId: string | null;
  creditNoteId: string | null;
  clientId: string;
  refundDate: string;
  amount: string;
  method: string;
  reference: string | null;
}

const methodLabel = (m: string) => REFUND_METHODS.find((x) => x.value === m)?.label ?? m;

interface WriteOff {
  id: string;
  invoiceId: string;
  amount: string;
  writtenOffOn: string;
  reason: string;
  reviewStatus: string;
}
interface OpenInvoice {
  id: string;
  invoiceNumber: string | null;
  balance: string;
  status: string;
}

export function ReceiptsList() {
  const corp = useCorporation();
  const pay = useApi<{ items: Payment[] }>(corp ? corp.path('/payments') : null);
  const refunds = useApi<{ items: Refund[] }>(corp ? corp.path('/refunds') : null);
  const clients = useApi<{ items: { id: string; name: string }[] }>(
    corp ? corp.path('/clients?limit=100') : null,
  );
  const writeOffs = useApi<{ items: WriteOff[] }>(corp ? corp.path('/write-offs') : null);
  const action = useAction();
  const [applying, setApplying] = React.useState<Payment | null>(null);
  const [applyRequestId, setApplyRequestId] = React.useState('');
  const openInvoices = useApi<{ items: OpenInvoice[] }>(
    corp && applying
      ? corp.path(`/invoices?clientId=${applying.clientId}&status=issued&limit=100`)
      : null,
  );
  const [voiding, setVoiding] = React.useState<Payment | null>(null);
  const [refunding, setRefunding] = React.useState<RefundTarget | null>(null);
  if (!corp) return null;
  const canVoid = corp.can('invoice.void');
  const canWrite = corp.can('invoice.write');
  const canReview = corp.can('expense.review');
  const name = (id: string) => clients.data?.items.find((c) => c.id === id)?.name ?? '';
  const reload = () => {
    pay.reload();
    refunds.reload();
    writeOffs.reload();
  };

  async function submitApply(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!applying) return;
    const v = formValues(e.currentTarget);
    if (
      await action.run(() =>
        apiFetch('POST', corp!.path(`/payments/${applying.id}/allocations`), {
          invoiceId: v.invoiceId,
          amount: v.amount,
          allocatedOn: v.allocatedOn,
          clientRequestId: applyRequestId,
        }),
      )
    ) {
      setApplying(null);
      reload();
    }
  }
  async function markReviewed(id: string) {
    if (await action.run(() => apiFetch('POST', corp!.path(`/write-offs/${id}/review`), {})))
      reload();
  }
  async function submitVoid(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!voiding) return;
    const v = formValues(e.currentTarget);
    if (
      await action.run(() =>
        apiFetch('POST', corp!.path(`/payments/${voiding.id}/void`), {
          voidDate: v.voidDate,
          reason: v.reason,
        }),
      )
    ) {
      setVoiding(null);
      reload();
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <PageIntro
        title="Receipts"
        lead="Money received from clients. To record a payment, open the invoice it pays. A receipt that was entered by mistake is voided, never deleted. Money that was never applied to an invoice can be refunded."
      />
      <LoadState loading={pay.loading} error={pay.error} hasData={!!pay.data} onRetry={pay.reload}>
        {pay.data && pay.data.items.length === 0 ? (
          <EmptyState
            icon={<Banknote aria-hidden />}
            title="No receipts yet"
            description="Payments you record against an invoice appear here."
          />
        ) : pay.data ? (
          <Table label="Receipts">
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Client</TableHead>
                <TableHead>Method</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead className="text-right">Not applied</TableHead>
                <TableHead>Status</TableHead>
                {canVoid ? (
                  <TableHead className="text-right">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                ) : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {pay.data.items.map((p) => (
                <TableRow key={p.id}>
                  <TableCell className="num">{p.paymentDate}</TableCell>
                  <TableCell>{name(p.clientId)}</TableCell>
                  <TableCell>
                    {methodLabel(p.method)}
                    {p.reference ? ` · ${p.reference}` : ''}
                  </TableCell>
                  <TableCell className="text-right">
                    <Money value={p.amount} />
                  </TableCell>
                  <TableCell className="text-right">
                    <Money value={p.unapplied} />
                  </TableCell>
                  <TableCell>
                    {p.voidedAt ? (
                      <StatusBadge tone="neutral">Voided</StatusBadge>
                    ) : Number(p.unapplied) > 0 ? (
                      <StatusBadge tone="warning">Part not applied</StatusBadge>
                    ) : (
                      <StatusBadge tone="positive">Applied</StatusBadge>
                    )}
                  </TableCell>
                  {canVoid ? (
                    <TableCell className="text-right">
                      {!p.voidedAt ? (
                        <span className="inline-flex gap-2">
                          {Number(p.unapplied) > 0 && canWrite ? (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                action.reset();
                                setApplyRequestId(newId());
                                setApplying(p);
                              }}
                            >
                              Apply
                            </Button>
                          ) : null}
                          {Number(p.unapplied) > 0 ? (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                setRefunding({
                                  kind: 'payment',
                                  id: p.id,
                                  unapplied: p.unapplied,
                                  label: `Receipt of ${p.amount} from ${name(p.clientId)}`,
                                })
                              }
                            >
                              Refund
                            </Button>
                          ) : null}
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              action.reset();
                              setVoiding(p);
                            }}
                          >
                            Void
                          </Button>
                        </span>
                      ) : null}
                    </TableCell>
                  ) : null}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : null}
      </LoadState>

      {refunds.data && refunds.data.items.length > 0 ? (
        <section aria-labelledby="refunds-h" className="flex flex-col gap-2">
          <h2 id="refunds-h" className="t-section-title">
            Refunds
          </h2>
          <Table label="Refunds">
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Client</TableHead>
                <TableHead>Of</TableHead>
                <TableHead>Method</TableHead>
                <TableHead className="text-right">Amount</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {refunds.data.items.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="num">{r.refundDate}</TableCell>
                  <TableCell>{name(r.clientId)}</TableCell>
                  <TableCell>{r.paymentId ? 'A receipt' : 'A credit note'}</TableCell>
                  <TableCell>
                    {methodLabel(r.method)}
                    {r.reference ? ` · ${r.reference}` : ''}
                  </TableCell>
                  <TableCell className="text-right">
                    <Money value={r.amount} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </section>
      ) : null}

      {writeOffs.data && writeOffs.data.items.length > 0 ? (
        <section aria-labelledby="writeoffs-h" className="flex flex-col gap-2">
          <h2 id="writeoffs-h" className="t-section-title">
            Write-offs
          </h2>
          <p className="t-meta">
            A write-off is flagged for your accountant to review. This app does not adjust the
            GST/HST on a write-off.
          </p>
          <FormError message={voiding || applying ? null : action.error} />
          <Table label="Write-offs">
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Reason</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead>Review</TableHead>
                <TableHead className="text-right">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {writeOffs.data.items.map((w) => (
                <TableRow key={w.id}>
                  <TableCell className="num">{w.writtenOffOn}</TableCell>
                  <TableCell>{w.reason}</TableCell>
                  <TableCell className="text-right">
                    <Money value={w.amount} />
                  </TableCell>
                  <TableCell>
                    {w.reviewStatus === 'reviewed' ? (
                      <StatusBadge tone="positive">Reviewed</StatusBadge>
                    ) : (
                      <StatusBadge tone="warning">Review required</StatusBadge>
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    {w.reviewStatus !== 'reviewed' && canReview ? (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={action.busy}
                        onClick={() => markReviewed(w.id)}
                      >
                        Mark reviewed
                      </Button>
                    ) : null}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </section>
      ) : null}

      <FormDialog
        open={applying !== null}
        onOpenChange={(o) => !o && setApplying(null)}
        title="Apply to an invoice"
        description={
          applying
            ? `Up to ${applying.unapplied} of this receipt has not been applied. Choose an open invoice of the same client.`
            : ''
        }
      >
        <form onSubmit={submitApply} className="flex flex-col gap-4">
          <FormError message={action.error} />
          <SelectField
            name="invoiceId"
            label="Invoice *"
            required
            placeholder="Choose an invoice"
            options={(openInvoices.data?.items ?? [])
              .filter((i) => Number(i.balance) > 0)
              .map((i) => ({
                value: i.id,
                label: `${i.invoiceNumber ?? 'Draft'} (owing ${i.balance})`,
              }))}
          />
          <TextField
            name="amount"
            label="Amount *"
            required
            inputMode="decimal"
            defaultValue={applying?.unapplied ?? ''}
          />
          <TextField
            name="allocatedOn"
            label="Date *"
            type="date"
            required
            defaultValue={todayIn(corp.timezone)}
          />
          <FormActions busy={action.busy} submitLabel="Apply" onCancel={() => setApplying(null)} />
        </form>
      </FormDialog>
      <FormDialog
        open={voiding !== null}
        onOpenChange={(o) => !o && setVoiding(null)}
        title="Void this receipt"
        description="Reverses the receipt and every later application of it, so the invoices it paid owe the money again. The receipt stays on record. A receipt that was partly refunded cannot be voided."
      >
        <form onSubmit={submitVoid} className="flex flex-col gap-4">
          <FormError message={action.error} />
          <TextField
            name="voidDate"
            label="Void date *"
            type="date"
            required
            defaultValue={todayIn(corp.timezone)}
          />
          <AreaField name="reason" label="Reason *" required minLength={5} />
          <FormActions
            busy={action.busy}
            submitLabel="Void receipt"
            onCancel={() => setVoiding(null)}
          />
        </form>
      </FormDialog>
      <RefundDialog target={refunding} onClose={() => setRefunding(null)} onDone={reload} />
    </div>
  );
}
