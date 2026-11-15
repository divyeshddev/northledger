'use client';

import * as React from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft, Download, FileMinus, Plus, Send, Trash2 } from 'lucide-react';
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
import { InvoiceStatus, newId, todayIn } from '@/components/finance/status';
import { Money } from '@/components/financial/money';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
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
import { useCorporation } from '../../use-corporation';

interface Line {
  id?: string;
  description: string;
  quantity: string;
  unitPrice: string;
  taxCode: string;
  revenueAccountId?: string | null;
  lineTotal?: string;
  taxAmount?: string;
  timeEntryIds: string[];
}
interface Invoice {
  id: string;
  clientId: string;
  clientName: string;
  invoiceNumber: string | null;
  status: string;
  derivedStatus: string;
  issueDate: string;
  dueDate: string;
  paymentTermsDays: number;
  placeOfSupplyProvince: string | null;
  notes: string | null;
  subtotal: string;
  taxTotal: string;
  total: string;
  paid: string;
  credited: string;
  writtenOff: string;
  balance: string;
  sentAt: string | null;
  voidReason: string | null;
  rowVersion: number;
  lines: {
    id: string;
    description: string;
    quantity: string;
    unitPrice: string;
    lineTotal: string;
    taxCode: string;
    taxRate: string;
    taxAmount: string;
    revenueAccountId: string | null;
  }[];
  timeEntries: { timeEntryId: string; invoiceLineId: string }[];
  payments: { id: string; amount: string; allocatedOn: string }[];
}
const TAX_OPTIONS = [
  { value: 'gst_hst', label: 'GST/HST' },
  { value: 'zero_rated', label: 'Zero-rated' },
  { value: 'exempt', label: 'Exempt' },
  { value: 'none', label: 'No tax (not registered)' },
];
const METHODS = [
  { value: 'etransfer', label: 'e-Transfer' },
  { value: 'cheque', label: 'Cheque' },
  { value: 'direct_deposit', label: 'Direct deposit' },
  { value: 'card', label: 'Card' },
  { value: 'cash', label: 'Cash' },
  { value: 'other', label: 'Other' },
];

export function InvoiceDetail() {
  const corp = useCorporation();
  const { invoiceId } = useParams<{ invoiceId: string }>();
  const api = useApi<Invoice>(corp ? corp.path(`/invoices/${invoiceId}`) : null);
  return (
    <div className="flex flex-col gap-6">
      <Link
        href="/invoices"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline"
      >
        <ArrowLeft className="size-4" aria-hidden /> Invoices
      </Link>
      <LoadState loading={api.loading} error={api.error} hasData={!!api.data} onRetry={api.reload}>
        {api.data ? (
          <InvoiceView
            key={`${api.data.id}-${api.data.rowVersion}-${api.data.status}`}
            inv={api.data}
            invoiceId={invoiceId}
            reload={api.reload}
          />
        ) : null}
      </LoadState>
    </div>
  );
}

function InvoiceView({
  inv,
  invoiceId,
  reload,
}: {
  inv: Invoice;
  invoiceId: string;
  reload: () => void;
}) {
  const corp = useCorporation();
  const router = useRouter();
  const banks = useApi<{
    items: { id: string; name: string; accountType: string; status: string }[];
  }>(corp ? corp.path('/bank-accounts') : null);
  const action = useAction();
  const [lines, setLines] = React.useState<Line[]>(() =>
    inv.lines.map((l) => ({
      id: l.id,
      description: l.description,
      quantity: String(Number(l.quantity)),
      unitPrice: l.unitPrice,
      taxCode: l.taxCode,
      revenueAccountId: l.revenueAccountId,
      lineTotal: l.lineTotal,
      taxAmount: l.taxAmount,
      timeEntryIds: inv.timeEntries
        .filter((t) => t.invoiceLineId === l.id)
        .map((t) => t.timeEntryId),
    })),
  );
  const [notes, setNotes] = React.useState(inv.notes ?? '');
  const [issueDate, setIssueDate] = React.useState(inv.issueDate);
  const [dialog, setDialog] = React.useState<'pay' | 'void' | 'credit' | 'writeoff' | null>(null);
  const api = { reload };
  const [writeOffRequestId, setWriteOffRequestId] = React.useState(newId);

  if (!corp) return null;
  const canWrite = corp.can('invoice.write');
  const canVoid = corp.can('invoice.void');
  const base = corp.path(`/invoices/${invoiceId}`);

  const draftBody = (current: Line[]) => ({
    clientId: inv.clientId,
    issueDate,
    paymentTermsDays: inv.paymentTermsDays,
    notes: notes.trim() === '' ? null : notes.trim(),
    expectedRowVersion: inv.rowVersion,
    lines: current.map((l) => ({
      description: l.description,
      quantity: l.quantity,
      unitPrice: l.unitPrice,
      taxCode: l.taxCode,
      ...(l.revenueAccountId ? { revenueAccountId: l.revenueAccountId } : {}),
      ...(l.timeEntryIds.length > 0 ? { timeEntryIds: l.timeEntryIds } : {}),
    })),
  });

  async function save() {
    const ok = await action.run(() => apiFetch('PUT', base, draftBody(lines)));
    if (ok) api.reload();
    return !!ok;
  }
  async function issue() {
    if (!(await save())) return;
    const res = await action.run(() => apiFetch('POST', `${base}/issue`, {}));
    if (res) api.reload();
  }
  async function addTime() {
    if (!(await save())) return;
    if (await action.run(() => apiFetch('POST', `${base}/unbilled-time`, {}))) api.reload();
  }
  async function remove() {
    if (!window.confirm('Delete this draft? Time on it becomes unbilled again.')) return;
    if (await action.run(() => apiFetch('DELETE', base))) router.push('/invoices');
  }
  const patchLine = (i: number, patch: Partial<Line>) =>
    setLines((ls) => (ls ? ls.map((l, k) => (k === i ? { ...l, ...patch } : l)) : ls));

  async function submitPayment(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = formValues(e.currentTarget);
    const ok = await action.run(() =>
      apiFetch('POST', corp!.path('/payments'), {
        clientId: inv.clientId,
        bankAccountId: v.bankAccountId,
        paymentDate: v.paymentDate,
        amount: v.amount,
        method: v.method,
        reference: v.reference ?? '',
        clientRequestId: newId(),
        allocations: Number(v.allocate ?? '0') > 0 ? [{ invoiceId, amount: v.allocate! }] : [],
      }),
    );
    if (ok) {
      setDialog(null);
      api.reload();
    }
  }
  async function submitVoid(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = formValues(e.currentTarget);
    if (
      await action.run(() =>
        apiFetch('POST', `${base}/void`, { voidDate: v.voidDate, reason: v.reason }),
      )
    ) {
      setDialog(null);
      api.reload();
    }
  }
  async function submitWriteOff(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = formValues(e.currentTarget);
    if (
      await action.run(() =>
        apiFetch('POST', `${base}/write-off`, {
          amount: v.amount,
          writtenOffOn: v.writtenOffOn,
          reason: v.reason,
          clientRequestId: writeOffRequestId,
        }),
      )
    ) {
      setDialog(null);
      api.reload();
    }
  }
  async function submitCredit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = formValues(e.currentTarget);
    const created = await action.run(() =>
      apiFetch<{ id: string }>('POST', corp!.path('/credit-notes'), {
        invoiceId,
        issueDate: v.issueDate,
        reason: v.reason,
        clientRequestId: newId(),
        lines: [
          { description: v.description, quantity: '1', unitPrice: v.amount, taxCode: v.taxCode },
        ],
      }),
    );
    if (!created) return;
    if (
      await action.run(() => apiFetch('POST', corp!.path(`/credit-notes/${created.id}/issue`), {}))
    ) {
      setDialog(null);
      api.reload();
    }
  }

  const draft = inv.status === 'draft';
  return (
    <div className="flex flex-col gap-6">
      <>
        <PageIntro
          title={inv.invoiceNumber ? `Invoice ${inv.invoiceNumber}` : 'Draft invoice'}
          lead={
            <span className="flex flex-wrap items-center gap-2">
              {inv.clientName} · issue date {inv.issueDate} · due {inv.dueDate}{' '}
              <InvoiceStatus status={inv.derivedStatus} />
            </span>
          }
          actions={
            <>
              {!draft ? (
                <Button variant="outline" asChild>
                  <a href={`/api/v1${base}/pdf`} target="_blank" rel="noopener noreferrer">
                    <Download aria-hidden /> PDF
                  </a>
                </Button>
              ) : null}
              {inv.status === 'issued' && canWrite && !inv.sentAt ? (
                <Button
                  variant="outline"
                  disabled={action.busy}
                  onClick={async () => {
                    if (await action.run(() => apiFetch('POST', `${base}/send`, {}))) api.reload();
                  }}
                >
                  <Send aria-hidden /> Mark as sent
                </Button>
              ) : null}
              {inv.status === 'issued' && canWrite && Number(inv.balance) > 0 ? (
                <Button
                  onClick={() => {
                    action.reset();
                    setDialog('pay');
                  }}
                >
                  Record payment
                </Button>
              ) : null}
              {inv.status === 'issued' && canVoid ? (
                <Button
                  variant="outline"
                  onClick={() => {
                    action.reset();
                    setDialog('credit');
                  }}
                >
                  <FileMinus aria-hidden /> Credit note
                </Button>
              ) : null}
              {inv.status === 'issued' && canVoid && Number(inv.balance) > 0 ? (
                <Button
                  variant="outline"
                  onClick={() => {
                    action.reset();
                    setWriteOffRequestId(newId());
                    setDialog('writeoff');
                  }}
                >
                  Write off
                </Button>
              ) : null}
              {inv.status === 'issued' &&
              canVoid &&
              Number(inv.paid) === 0 &&
              Number(inv.credited) === 0 &&
              Number(inv.writtenOff) === 0 ? (
                <Button
                  variant="outline"
                  onClick={() => {
                    action.reset();
                    setDialog('void');
                  }}
                >
                  Void
                </Button>
              ) : null}
            </>
          }
        />
        <FormError message={dialog === null ? action.error : null} />
        {inv.sentAt ? <p className="t-meta">Marked as sent on {inv.sentAt.slice(0, 10)}.</p> : null}
        {inv.status === 'void' ? (
          <Alert tone="info">This invoice was voided: {inv.voidReason}</Alert>
        ) : null}
        {Number(inv.writtenOff) > 0 ? (
          <Alert tone="info">
            Part of this invoice was written off as a bad debt. A write-off is flagged for your
            accountant to review. This app does not adjust the GST/HST on a write-off; ask your
            accountant whether a bad-debt adjustment applies.
          </Alert>
        ) : null}

        <Table label="Invoice lines">
          <TableHeader>
            <TableRow>
              <TableHead>Description</TableHead>
              <TableHead className="text-right">Qty</TableHead>
              <TableHead className="text-right">Unit price</TableHead>
              <TableHead>Tax</TableHead>
              <TableHead className="text-right">Amount</TableHead>
              {draft ? (
                <TableHead className="text-right">
                  <span className="sr-only">Remove</span>
                </TableHead>
              ) : null}
            </TableRow>
          </TableHeader>
          <TableBody>
            {lines.map((l, i) => (
              <TableRow key={l.id ?? `n${i}`}>
                {draft && canWrite ? (
                  <>
                    <TableCell>
                      <Input
                        aria-label={`Line ${i + 1} description`}
                        className="min-w-56"
                        value={l.description}
                        onChange={(e) => patchLine(i, { description: e.target.value })}
                      />
                    </TableCell>
                    <TableCell>
                      <Input
                        aria-label={`Line ${i + 1} quantity`}
                        inputMode="decimal"
                        className="min-w-20 text-right"
                        value={l.quantity}
                        onChange={(e) => patchLine(i, { quantity: e.target.value })}
                        disabled={l.timeEntryIds.length > 0}
                      />
                    </TableCell>
                    <TableCell>
                      <Input
                        aria-label={`Line ${i + 1} unit price`}
                        inputMode="decimal"
                        className="min-w-28 text-right"
                        value={l.unitPrice}
                        onChange={(e) => patchLine(i, { unitPrice: e.target.value })}
                        disabled={l.timeEntryIds.length > 0}
                      />
                    </TableCell>
                    <TableCell>
                      <select
                        aria-label={`Line ${i + 1} tax`}
                        className="h-9 rounded-md border bg-background px-2 text-sm"
                        value={l.taxCode}
                        onChange={(e) => patchLine(i, { taxCode: e.target.value })}
                      >
                        {TAX_OPTIONS.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    </TableCell>
                    <TableCell className="text-right">
                      {l.lineTotal ? (
                        <Money value={l.lineTotal} />
                      ) : (
                        <span className="text-muted-foreground">after save</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        size="sm"
                        variant="outline"
                        aria-label={`Remove line ${i + 1}`}
                        onClick={() => setLines(lines.filter((_x, k) => k !== i))}
                      >
                        <Trash2 aria-hidden />
                      </Button>
                    </TableCell>
                  </>
                ) : (
                  <>
                    <TableCell>{l.description}</TableCell>
                    <TableCell className="num text-right">{l.quantity}</TableCell>
                    <TableCell className="text-right">
                      <Money value={l.unitPrice} />
                    </TableCell>
                    <TableCell>
                      {TAX_OPTIONS.find((o) => o.value === l.taxCode)?.label ?? l.taxCode}
                    </TableCell>
                    <TableCell className="text-right">
                      <Money value={l.lineTotal ?? '0.00'} />
                    </TableCell>
                  </>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>

        {draft && canWrite ? (
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              onClick={() =>
                setLines([
                  ...lines,
                  {
                    description: '',
                    quantity: '1',
                    unitPrice: '0.00',
                    taxCode: 'gst_hst',
                    timeEntryIds: [],
                  },
                ])
              }
            >
              <Plus aria-hidden /> Add line
            </Button>
            <Button variant="outline" disabled={action.busy} onClick={addTime}>
              Add unbilled time
            </Button>
          </div>
        ) : null}
        {draft && canWrite ? (
          <div className="max-w-xs">
            <TextField
              name="issueDate"
              label="Invoice date"
              type="date"
              value={issueDate}
              onChange={(e) => setIssueDate(e.target.value)}
              hint="The due date follows the client's payment terms."
            />
          </div>
        ) : null}
        {draft ? (
          <div className="max-w-xl">
            <AreaField
              name="notes"
              label="Notes on the invoice"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              disabled={!canWrite}
            />
          </div>
        ) : inv.notes ? (
          <p className="max-w-prose text-sm">{inv.notes}</p>
        ) : null}

        <dl className="ml-auto grid w-full max-w-xs grid-cols-2 gap-x-4 gap-y-1 text-sm">
          <dt>Subtotal</dt>
          <dd className="text-right">
            <Money value={inv.subtotal} />
          </dd>
          <dt>GST/HST{inv.placeOfSupplyProvince ? ` (${inv.placeOfSupplyProvince})` : ''}</dt>
          <dd className="text-right">
            <Money value={inv.taxTotal} />
          </dd>
          <dt className="font-semibold">Total</dt>
          <dd className="text-right font-semibold">
            <Money value={inv.total} />
          </dd>
          {!draft ? (
            <>
              <dt>Paid</dt>
              <dd className="text-right">
                <Money value={inv.paid} />
              </dd>
              <dt>Credited</dt>
              <dd className="text-right">
                <Money value={inv.credited} />
              </dd>
              {Number(inv.writtenOff) > 0 ? (
                <>
                  <dt>Written off</dt>
                  <dd className="text-right">
                    <Money value={inv.writtenOff} />
                  </dd>
                </>
              ) : null}
              <dt className="font-semibold">Balance</dt>
              <dd className="text-right font-semibold">
                <Money value={inv.balance} />
              </dd>
            </>
          ) : null}
        </dl>
        {draft ? (
          <p className="t-meta">
            Totals shown after Save are calculated by the server. The invoice number is assigned
            when you issue it. The GST/HST rate is the one recorded for the client&apos;s province
            on the invoice date. It was read from the CRA website by a tool and has not been
            confirmed by a person, so treat it as an estimate and confirm it with your accountant.
          </p>
        ) : null}
        {draft && canWrite ? (
          <div className="flex flex-wrap gap-2">
            <Button disabled={action.busy} onClick={issue}>
              Issue invoice
            </Button>
            <Button variant="outline" disabled={action.busy} onClick={save}>
              Save draft
            </Button>
            <Button variant="outline" disabled={action.busy} onClick={remove}>
              <Trash2 aria-hidden /> Delete draft
            </Button>
          </div>
        ) : null}
        {inv.payments.length > 0 ? (
          <section aria-labelledby="pay-h" className="flex flex-col gap-2">
            <h2 id="pay-h" className="t-section-title">
              Payments applied
            </h2>
            <ul className="text-sm">
              {inv.payments.map((p) => (
                <li key={p.id}>
                  {p.allocatedOn}: <Money value={p.amount} />
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <FormDialog
          open={dialog === 'pay'}
          onOpenChange={(o) => !o && setDialog(null)}
          title="Record a payment"
          description="The money must name the bank account it was received into."
        >
          <form onSubmit={submitPayment} className="flex flex-col gap-4">
            <FormError message={action.error} />
            <SelectField
              name="bankAccountId"
              label="Received into *"
              required
              placeholder="Choose an account"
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
              name="paymentDate"
              label="Date received *"
              type="date"
              required
              defaultValue={todayIn(corp.timezone)}
            />
            <TextField
              name="amount"
              label="Amount received *"
              required
              inputMode="decimal"
              defaultValue={inv.balance}
              hint="More than the balance is held as an unapplied receipt."
            />
            <TextField
              name="allocate"
              label="Apply to this invoice"
              inputMode="decimal"
              defaultValue={inv.balance}
              hint="Leave 0 to hold the whole payment unapplied."
            />
            <SelectField name="method" label="Method *" required options={METHODS} />
            <TextField name="reference" label="Reference" />
            <FormActions
              busy={action.busy}
              submitLabel="Record payment"
              onCancel={() => setDialog(null)}
            />
          </form>
        </FormDialog>
        <FormDialog
          open={dialog === 'void'}
          onOpenChange={(o) => !o && setDialog(null)}
          title="Void this invoice"
          description="A reversing entry is posted and the time on it becomes unbilled. An invoice with payments or credits cannot be voided."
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
              submitLabel="Void invoice"
              onCancel={() => setDialog(null)}
            />
          </form>
        </FormDialog>
        <FormDialog
          open={dialog === 'writeoff'}
          onOpenChange={(o) => !o && setDialog(null)}
          title="Write off a bad debt"
          description="Use this when the client will not pay. The amount moves from receivables to bad debts and is flagged for your accountant to review. The GST/HST is not adjusted."
        >
          <form onSubmit={submitWriteOff} className="flex flex-col gap-4">
            <FormError message={action.error} />
            <TextField
              name="amount"
              label="Amount to write off *"
              required
              inputMode="decimal"
              defaultValue={inv.balance}
              hint={`The balance is ${inv.balance}.`}
            />
            <TextField
              name="writtenOffOn"
              label="Date *"
              type="date"
              required
              defaultValue={todayIn(corp.timezone)}
            />
            <AreaField name="reason" label="Reason *" required minLength={5} />
            <FormActions
              busy={action.busy}
              submitLabel="Write off"
              onCancel={() => setDialog(null)}
            />
          </form>
        </FormDialog>
        <FormDialog
          open={dialog === 'credit'}
          onOpenChange={(o) => !o && setDialog(null)}
          title="Issue a credit note"
          description="Reduces what the client owes, or is held as a credit if the invoice is already paid."
        >
          <form onSubmit={submitCredit} className="flex flex-col gap-4">
            <FormError message={action.error} />
            <TextField
              name="issueDate"
              label="Credit note date *"
              type="date"
              required
              defaultValue={todayIn(corp.timezone)}
            />
            <TextField
              name="description"
              label="What is being credited *"
              required
              defaultValue="Credit"
            />
            <TextField name="amount" label="Amount before tax *" required inputMode="decimal" />
            <SelectField
              name="taxCode"
              label="Tax *"
              required
              options={TAX_OPTIONS}
              defaultValue="gst_hst"
              hint="Tax is calculated at the rate of the original invoice date."
            />
            <AreaField name="reason" label="Reason *" required />
            <FormActions
              busy={action.busy}
              submitLabel="Issue credit note"
              onCancel={() => setDialog(null)}
            />
          </form>
        </FormDialog>
      </>
    </div>
  );
}
