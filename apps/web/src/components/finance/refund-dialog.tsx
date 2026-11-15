'use client';

import * as React from 'react';
import { FormDialog } from '@/components/data/form-dialog';
import {
  FormActions,
  FormError,
  SelectField,
  TextField,
  formValues,
} from '@/components/data/forms';
import { newId, todayIn } from '@/components/finance/status';
import { apiFetch } from '@/lib/api-fetch';
import { useAction, useApi } from '@/lib/use-api';
import { useCorporation } from '@/app/(dashboard)/use-corporation';

export const REFUND_METHODS = [
  { value: 'etransfer', label: 'e-Transfer' },
  { value: 'cheque', label: 'Cheque' },
  { value: 'direct_deposit', label: 'Direct deposit' },
  { value: 'card', label: 'Card' },
  { value: 'cash', label: 'Cash' },
  { value: 'other', label: 'Other' },
];

export interface RefundTarget {
  kind: 'payment' | 'credit_note';
  id: string;
  /** What can still be refunded, from the server. */
  unapplied: string;
  label: string;
}

/**
 * Refund of money that was never applied to an invoice (an unapplied receipt or an unapplied credit note). The server caps
 * the amount at what is unapplied and refuses a refund dated before the document; this form only collects the details.
 */
export function RefundDialog({
  target,
  onClose,
  onDone,
}: {
  target: RefundTarget | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const corp = useCorporation();
  const banks = useApi<{
    items: { id: string; name: string; accountType: string; status: string }[];
  }>(corp && target ? corp.path('/bank-accounts') : null);
  const action = useAction();
  // one request id per opened dialog, so a double submit is a replay and not a second refund
  const requestId = React.useMemo(() => (target ? newId() : ''), [target]);
  if (!corp) return null;

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!target) return;
    const v = formValues(e.currentTarget);
    const ok = await action.run(() =>
      apiFetch('POST', corp!.path('/refunds'), {
        ...(target.kind === 'payment' ? { paymentId: target.id } : { creditNoteId: target.id }),
        bankAccountId: v.bankAccountId,
        refundDate: v.refundDate,
        amount: v.amount,
        method: v.method,
        reference: v.reference ?? '',
        clientRequestId: requestId,
      }),
    );
    if (ok) {
      onClose();
      onDone();
    }
  }

  return (
    <FormDialog
      open={target !== null}
      onOpenChange={(o) => !o && onClose()}
      title="Refund to the client"
      description={
        target
          ? `${target.label}. Only money that was never applied to an invoice can be refunded: up to ${target.unapplied}.`
          : ''
      }
    >
      <form onSubmit={submit} className="flex flex-col gap-4">
        <FormError message={action.error} />
        <SelectField
          name="bankAccountId"
          label="Paid from *"
          required
          placeholder="Choose a bank account"
          options={(banks.data?.items ?? [])
            .filter(
              (b) =>
                b.status === 'active' &&
                b.accountType !== 'credit_card' &&
                b.accountType !== 'line_of_credit',
            )
            .map((b) => ({ value: b.id, label: b.name }))}
        />
        <TextField
          name="amount"
          label="Amount *"
          required
          inputMode="decimal"
          defaultValue={target?.unapplied ?? ''}
        />
        <TextField
          name="refundDate"
          label="Date *"
          type="date"
          required
          defaultValue={todayIn(corp.timezone)}
        />
        <SelectField name="method" label="Method *" required options={REFUND_METHODS} />
        <TextField name="reference" label="Reference" maxLength={100} />
        <FormActions busy={action.busy} submitLabel="Refund" onCancel={onClose} />
      </form>
    </FormDialog>
  );
}
