'use client';

import * as React from 'react';
import { Banknote } from 'lucide-react';
import { FormDialog } from '@/components/data/form-dialog';
import { AreaField, FormActions, FormError, TextField, formValues } from '@/components/data/forms';
import { LoadState, PageIntro } from '@/components/data/state';
import {
  REFUND_METHODS,
  RefundDialog,
  type RefundTarget,
} from '@/components/finance/refund-dialog';
import { todayIn } from '@/components/finance/status';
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

export function ReceiptsList() {
  const corp = useCorporation();
  const pay = useApi<{ items: Payment[] }>(corp ? corp.path('/payments') : null);
  const refunds = useApi<{ items: Refund[] }>(corp ? corp.path('/refunds') : null);
  const clients = useApi<{ items: { id: string; name: string }[] }>(
    corp ? corp.path('/clients?limit=100') : null,
  );
  const action = useAction();
  const [voiding, setVoiding] = React.useState<Payment | null>(null);
  const [refunding, setRefunding] = React.useState<RefundTarget | null>(null);
  if (!corp) return null;
  const canVoid = corp.can('invoice.void');
  const name = (id: string) => clients.data?.items.find((c) => c.id === id)?.name ?? '';
  const reload = () => {
    pay.reload();
    refunds.reload();
  };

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
