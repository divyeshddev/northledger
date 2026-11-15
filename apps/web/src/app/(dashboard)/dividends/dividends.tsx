'use client';

import * as React from 'react';
import { Coins } from 'lucide-react';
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
import { newId, todayIn } from '@/components/finance/status';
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
import { ELIGIBLE_DIVIDEND_NOTE } from '@northledger/domain/compensation';
import { useCorporation } from '../use-corporation';

interface Dividend {
  id: string;
  shareholderId: string;
  shareholderName: string | null;
  declarationDate: string;
  paymentDate: string;
  dividendType: 'eligible' | 'non_eligible';
  grossAmount: string;
  taxYear: number;
  paymentReference: string | null;
  supportingDocumentId: string | null;
  t5Status: string;
  status: 'declared' | 'paid' | 'cancelled';
  settlementMethod: string | null;
  cancelReason: string | null;
}
const STATUS = {
  declared: { label: 'Declared, not yet paid', tone: 'warning' },
  paid: { label: 'Paid', tone: 'positive' },
  cancelled: { label: 'Cancelled', tone: 'neutral' },
} as const;
const T5 = {
  not_started: 'Not started',
  in_preparation: 'In preparation',
  filed: 'Filed',
  not_required: 'Not required',
} as const;

export function Dividends() {
  const corp = useCorporation();
  const list = useApi<{ items: Dividend[] }>(corp ? corp.path('/dividends') : null);
  const holders = useApi<{ items: { id: string; name: string; status: string }[] }>(
    corp ? corp.path('/shareholders') : null,
  );
  const banks = useApi<{
    items: { id: string; name: string; status: string; accountType: string }[];
  }>(corp ? corp.path('/bank-accounts') : null);
  const docs = useApi<{ items: { id: string; fileName: string; documentType: string }[] }>(
    corp ? corp.path('/documents') : null,
  );
  const [dialog, setDialog] = React.useState<
    { kind: 'declare' } | { kind: 'settle' | 'cancel' | 'records'; d: Dividend } | null
  >(null);
  const action = useAction();
  if (!corp) return null;
  const canWrite = corp.can('dividend.write');

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = formValues(e.currentTarget);
    const d = dialog!;
    let run: () => Promise<unknown>;
    if (d.kind === 'declare')
      run = () =>
        apiFetch('POST', corp!.path('/dividends'), {
          shareholderId: v.shareholderId,
          declarationDate: v.declarationDate,
          paymentDate: v.paymentDate,
          dividendType: v.dividendType,
          grossAmount: v.grossAmount,
          paymentReference: v.paymentReference ?? '',
          supportingDocumentId: v.supportingDocumentId ?? '',
          notes: v.notes ?? '',
          clientRequestId: newId(),
        });
    else if (d.kind === 'settle')
      run = () =>
        apiFetch('POST', corp!.path(`/dividends/${d.d.id}/settle`), {
          paidOn: v.paidOn,
          method: v.method,
          bankAccountId: v.method === 'bank_account' ? v.bankAccountId : '',
          reference: v.reference ?? '',
        });
    else if (d.kind === 'cancel')
      run = () =>
        apiFetch('POST', corp!.path(`/dividends/${d.d.id}/cancel`), {
          cancelDate: v.cancelDate,
          reason: v.reason,
        });
    else
      run = () =>
        apiFetch('PATCH', corp!.path(`/dividends/${d.d.id}`), {
          t5Status: v.t5Status,
          supportingDocumentId: v.supportingDocumentId ?? '',
          notes: v.notes ?? '',
        });
    const ok = await action.run(run);
    if (ok !== undefined) {
      setDialog(null);
      list.reload();
    }
  }
  const open = (d: NonNullable<typeof dialog>) => {
    action.reset();
    setDialog(d);
  };
  const activeBanks = (banks.data?.items ?? []).filter(
    (b) => b.status === 'active' && !['credit_card', 'line_of_credit'].includes(b.accountType),
  );

  return (
    <div className="flex flex-col gap-6">
      <PageIntro
        title="Dividends"
        lead="A dividend is a distribution of profit to a shareholder. It is not salary, not an expense, and has no CPP, EI or payroll withholding. It is kept apart from payroll everywhere."
        actions={
          canWrite ? (
            <Button onClick={() => open({ kind: 'declare' })}>Declare a dividend</Button>
          ) : null
        }
      />
      <Alert tone="info" role="status">
        NorthLedger records the dividend, its payment and the status of the T5 slip. It does not
        calculate gross-up, the dividend tax credit or anyone’s personal tax, and it does not
        compare salary with dividends. {ELIGIBLE_DIVIDEND_NOTE}
      </Alert>
      <LoadState
        loading={list.loading}
        error={list.error}
        hasData={!!list.data}
        onRetry={list.reload}
      >
        {list.data && list.data.items.length === 0 ? (
          <EmptyState
            icon={<Coins aria-hidden />}
            title="No dividends yet"
            description="Declare a dividend when the directors resolve to pay one. Attach the resolution so it is in the file."
          />
        ) : list.data ? (
          <Table label="Dividends">
            <TableHeader>
              <TableRow>
                <TableHead>Declared</TableHead>
                <TableHead>Shareholder</TableHead>
                <TableHead>Type</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Resolution</TableHead>
                <TableHead>T5 slip</TableHead>
                <TableHead>
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.data.items.map((d) => (
                <TableRow key={d.id}>
                  <TableCell className="num">{d.declarationDate}</TableCell>
                  <TableCell>{d.shareholderName ?? 'Shareholder'}</TableCell>
                  <TableCell>
                    {d.dividendType === 'eligible' ? 'Eligible' : 'Non-eligible'}
                  </TableCell>
                  <TableCell className="text-right">
                    <Money value={d.grossAmount} />
                  </TableCell>
                  <TableCell>
                    <StatusBadge tone={STATUS[d.status].tone}>{STATUS[d.status].label}</StatusBadge>
                    {d.status === 'paid' ? (
                      <p className="t-meta">
                        {d.paymentDate},{' '}
                        {d.settlementMethod === 'shareholder_loan'
                          ? 'credited to the shareholder loan'
                          : 'by bank payment'}
                      </p>
                    ) : null}
                    {d.status === 'cancelled' && d.cancelReason ? (
                      <p className="t-meta">{d.cancelReason}</p>
                    ) : null}
                  </TableCell>
                  <TableCell>
                    {d.supportingDocumentId
                      ? 'Attached'
                      : d.status === 'cancelled'
                        ? ''
                        : 'Missing'}
                  </TableCell>
                  <TableCell>{T5[d.t5Status as keyof typeof T5] ?? d.t5Status}</TableCell>
                  <TableCell className="text-right">
                    <div className="flex flex-wrap justify-end gap-2">
                      {canWrite && d.status === 'declared' ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => open({ kind: 'settle', d })}
                        >
                          Record payment
                        </Button>
                      ) : null}
                      {canWrite && d.status !== 'cancelled' ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => open({ kind: 'records', d })}
                        >
                          Resolution and T5
                        </Button>
                      ) : null}
                      {canWrite && d.status !== 'cancelled' ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => open({ kind: 'cancel', d })}
                        >
                          Cancel
                        </Button>
                      ) : null}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : null}
      </LoadState>

      {dialog ? (
        <FormDialog
          open
          onOpenChange={(o) => !o && setDialog(null)}
          title={
            {
              declare: 'Declare a dividend',
              settle: 'Record the payment',
              cancel: 'Cancel this dividend',
              records: 'Resolution and T5 status',
            }[dialog.kind]
          }
          description={
            dialog.kind === 'declare'
              ? 'This reduces retained earnings and creates an amount payable to the shareholder. It is never an expense.'
              : dialog.kind === 'settle'
                ? 'Pay it from a bank account, or credit it to the shareholder loan (the money stays in the corporation and is owed to the shareholder).'
                : dialog.kind === 'cancel'
                  ? 'The declaration (and the payment, if one was recorded) is reversed by opposite entries. Nothing is deleted.'
                  : 'These notes never change the books.'
          }
          wide={dialog.kind === 'declare'}
        >
          <form onSubmit={submit} className="flex flex-col gap-4">
            <FormError message={action.error} />
            {dialog.kind === 'declare' ? (
              <>
                <div className="grid gap-4 md:grid-cols-2">
                  <SelectField
                    name="shareholderId"
                    label="Shareholder *"
                    required
                    placeholder="Choose a shareholder"
                    options={(holders.data?.items ?? [])
                      .filter((h) => h.status === 'active')
                      .map((h) => ({ value: h.id, label: h.name }))}
                    error={action.fields.shareholderId}
                  />
                  <SelectField
                    name="dividendType"
                    label="Type *"
                    required
                    defaultValue="non_eligible"
                    options={[
                      { value: 'non_eligible', label: 'Non-eligible' },
                      { value: 'eligible', label: 'Eligible (must be designated)' },
                    ]}
                  />
                  <TextField
                    name="declarationDate"
                    label="Declaration date *"
                    type="date"
                    required
                    defaultValue={todayIn(corp.timezone)}
                    error={action.fields.declarationDate}
                  />
                  <TextField
                    name="paymentDate"
                    label="Payment date *"
                    type="date"
                    required
                    defaultValue={todayIn(corp.timezone)}
                    error={action.fields.paymentDate}
                  />
                  <TextField
                    name="grossAmount"
                    label="Amount *"
                    required
                    inputMode="decimal"
                    error={action.fields.grossAmount}
                  />
                  <TextField name="paymentReference" label="Payment reference" />
                </div>
                <SelectField
                  name="supportingDocumentId"
                  label="Resolution document"
                  placeholder="Attach later"
                  options={(docs.data?.items ?? []).map((d) => ({
                    value: d.id,
                    label: d.fileName,
                  }))}
                />
                <AreaField name="notes" label="Notes" />
              </>
            ) : null}
            {dialog.kind === 'settle' ? (
              <>
                <TextField
                  name="paidOn"
                  label="Date paid *"
                  type="date"
                  required
                  defaultValue={dialog.d.paymentDate}
                />
                <SelectField
                  name="method"
                  label="Settled by *"
                  defaultValue="bank_account"
                  options={[
                    { value: 'bank_account', label: 'Bank payment' },
                    { value: 'shareholder_loan', label: 'Credited to the shareholder loan' },
                  ]}
                />
                <SelectField
                  name="bankAccountId"
                  label="Bank account (for a bank payment)"
                  placeholder="Choose an account"
                  options={activeBanks.map((b) => ({ value: b.id, label: b.name }))}
                />
                <TextField name="reference" label="Payment reference" />
              </>
            ) : null}
            {dialog.kind === 'cancel' ? (
              <>
                <TextField
                  name="cancelDate"
                  label="Cancellation date *"
                  type="date"
                  required
                  defaultValue={todayIn(corp.timezone)}
                />
                <AreaField name="reason" label="Reason *" required />
              </>
            ) : null}
            {dialog.kind === 'records' ? (
              <>
                <SelectField
                  name="t5Status"
                  label="T5 slip preparation"
                  defaultValue={dialog.d.t5Status}
                  options={Object.entries(T5).map(([value, label]) => ({ value, label }))}
                  hint="NorthLedger tracks the status only; it does not produce the slip."
                />
                <SelectField
                  name="supportingDocumentId"
                  label="Resolution document"
                  defaultValue={dialog.d.supportingDocumentId ?? ''}
                  placeholder="None"
                  options={(docs.data?.items ?? []).map((d) => ({
                    value: d.id,
                    label: d.fileName,
                  }))}
                />
                <AreaField name="notes" label="Notes" />
              </>
            ) : null}
            <FormActions busy={action.busy} submitLabel="Save" onCancel={() => setDialog(null)} />
          </form>
        </FormDialog>
      ) : null}
    </div>
  );
}
