'use client';

import * as React from 'react';
import { Plus, Receipt } from 'lucide-react';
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
import { StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { inputClasses } from '@/components/ui/input';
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
import { cn } from '@/lib/utils';
import { useCorporation } from '../use-corporation';

interface Expense {
  id: string;
  expenseDate: string;
  description: string;
  categoryName: string;
  supplierName: string | null;
  totalAmount: string;
  expenseAmount: string;
  itcAmount: string;
  personalAmount: string;
  businessUsePercentage: string;
  paidByType: string;
  status: string;
  reviewStatus: string;
  unpaidBalance: string;
  receiptCount: number;
  rowVersion: number;
}
const PAID_BY = [
  { value: 'bank_account', label: 'A company bank or card account' },
  { value: 'shareholder', label: 'Personally by a shareholder' },
  { value: 'unpaid', label: 'Not paid yet (a bill to pay later)' },
];

export function ExpensesList() {
  const corp = useCorporation();
  const [status, setStatus] = React.useState('');
  const [dialog, setDialog] = React.useState<
    'new' | 'categorize' | { pay: Expense } | { void: Expense } | null
  >(null);
  const [paidBy, setPaidBy] = React.useState('bank_account');
  const [picked, setPicked] = React.useState<string[]>([]);
  const [moveNote, setMoveNote] = React.useState<string | null>(null);
  const api = useApi<{ items: Expense[]; total: number }>(
    corp ? corp.path(`/expenses?limit=100${status ? `&status=${status}` : ''}`) : null,
  );
  const lists = dialog ? corp : null;
  const cats = useApi<{ items: { id: string; name: string; groupName: string; status: string }[] }>(
    lists ? lists.path('/expense-categories') : null,
  );
  const banks = useApi<{ items: { id: string; name: string; status: string }[] }>(
    lists ? lists.path('/bank-accounts') : null,
  );
  const holders = useApi<{ items: { id: string; name: string; status: string }[] }>(
    lists ? lists.path('/shareholders') : null,
  );
  const suppliers = useApi<{ items: { id: string; name: string }[] }>(
    lists ? lists.path('/suppliers?status=active&limit=100') : null,
  );
  const action = useAction();
  if (!corp) return null;
  const canWrite = corp.can('expense.write');
  const canReview = corp.can('expense.review');
  const bankOptions = (banks.data?.items ?? [])
    .filter((b) => b.status === 'active')
    .map((b) => ({ value: b.id, label: b.name }));
  const holderOptions = (holders.data?.items ?? [])
    .filter((h) => h.status === 'active')
    .map((h) => ({ value: h.id, label: h.name }));

  async function create(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = formValues(e.currentTarget);
    const taxed = Number(v.taxAmount ?? '0') > 0;
    const ok = await action.run(() =>
      apiFetch('POST', corp!.path('/expenses'), {
        expenseDate: v.expenseDate,
        description: v.description,
        categoryId: v.categoryId,
        supplierId: v.supplierId ?? '',
        amountBeforeTax: v.amountBeforeTax,
        taxAmount: v.taxAmount ?? '0.00',
        taxCode: taxed ? 'gst_hst' : 'none',
        businessUsePercentage: v.businessUse ?? '100',
        classification: v.classification ?? 'operating',
        personalShareTreatment: v.treatment ?? 'charge_shareholder',
        paidByType: v.paidByType,
        paidByBankAccountId: v.paidByBankAccountId ?? '',
        paidByShareholderId: v.paidByShareholderId ?? '',
        chargedShareholderId: v.chargedShareholderId ?? '',
        notes: v.notes ?? '',
        clientRequestId: newId(),
      }),
    );
    if (ok) {
      setDialog(null);
      api.reload();
    }
  }
  async function post(x: Expense) {
    if (
      await action.run(() =>
        apiFetch('POST', corp!.path(`/expenses/${x.id}/post`), {
          expectedRowVersion: x.rowVersion,
        }),
      )
    )
      api.reload();
  }
  async function del(x: Expense) {
    if (!window.confirm('Delete this draft expense?')) return;
    if (await action.run(() => apiFetch('DELETE', corp!.path(`/expenses/${x.id}`)))) api.reload();
  }
  async function review(x: Expense) {
    if (
      await action.run(() =>
        apiFetch('POST', corp!.path(`/expenses/${x.id}/review`), { reviewStatus: 'reviewed' }),
      )
    )
      api.reload();
  }
  async function submitPay(e: React.FormEvent<HTMLFormElement>, x: Expense) {
    e.preventDefault();
    const v = formValues(e.currentTarget);
    if (
      await action.run(() =>
        apiFetch('POST', corp!.path(`/expenses/${x.id}/pay`), {
          bankAccountId: v.bankAccountId,
          paymentDate: v.paymentDate,
          amount: v.amount,
          reference: v.reference ?? '',
          clientRequestId: newId(),
        }),
      )
    ) {
      setDialog(null);
      api.reload();
    }
  }
  async function submitCategorize(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = formValues(e.currentTarget);
    const res = await action.run(() =>
      apiFetch<{ updated: string[]; skipped: { id: string; reason: string }[] }>(
        'POST',
        corp!.path('/expenses/categorize'),
        { categoryId: v.categoryId, expenseIds: picked },
      ),
    );
    if (res) {
      const skipped = res.skipped.length;
      setMoveNote(
        `${res.updated.length} expense${res.updated.length === 1 ? '' : 's'} moved.` +
          (skipped
            ? ` ${skipped} not moved: ${[...new Set(res.skipped.map((x) => x.reason))].join(' ')}`
            : ''),
      );
      setPicked([]);
      setDialog(null);
      api.reload();
    }
  }
  async function submitVoid(e: React.FormEvent<HTMLFormElement>, x: Expense) {
    e.preventDefault();
    const v = formValues(e.currentTarget);
    if (
      await action.run(() =>
        apiFetch('POST', corp!.path(`/expenses/${x.id}/void`), {
          voidDate: v.voidDate,
          reason: v.reason,
        }),
      )
    ) {
      setDialog(null);
      api.reload();
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <PageIntro
        title="Expenses"
        lead="Record what the corporation spent, who paid, and how much was for business. Categories are workflow labels, not CRA rulings. Input tax credits and meal limits are estimates that need review."
        actions={
          canWrite ? (
            <Button
              onClick={() => {
                action.reset();
                setPaidBy('bank_account');
                setDialog('new');
              }}
            >
              <Plus aria-hidden /> New expense
            </Button>
          ) : null
        }
      />
      <select
        aria-label="Show"
        className={cn(inputClasses, 'w-auto self-start')}
        value={status}
        onChange={(e) => setStatus(e.target.value)}
      >
        <option value="">All expenses</option>
        <option value="draft">Drafts</option>
        <option value="posted">Posted</option>
        <option value="void">Void</option>
      </select>
      {canWrite && picked.length > 0 ? (
        <div className="flex flex-wrap items-center gap-3">
          <span className="t-meta">{picked.length} selected</span>
          <Button
            variant="secondary"
            onClick={() => {
              action.reset();
              setMoveNote(null);
              setDialog('categorize');
            }}
          >
            Change category
          </Button>
          <Button variant="ghost" onClick={() => setPicked([])}>
            Clear selection
          </Button>
        </div>
      ) : null}
      {moveNote ? (
        <p role="status" className="t-meta">
          {moveNote}
        </p>
      ) : null}
      <FormError message={dialog === null ? action.error : null} />
      <LoadState loading={api.loading} error={api.error} hasData={!!api.data} onRetry={api.reload}>
        {api.data && api.data.items.length === 0 ? (
          <EmptyState
            icon={<Receipt aria-hidden />}
            title="No expenses yet"
            description="Add an expense, choose who paid and how much was for business, then post it to the books."
          />
        ) : api.data ? (
          <Table label="Expenses">
            <TableHeader>
              <TableRow>
                {canWrite ? (
                  <TableHead>
                    <span className="sr-only">Select drafts</span>
                  </TableHead>
                ) : null}
                <TableHead>Date</TableHead>
                <TableHead>Description</TableHead>
                <TableHead>Category</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead className="text-right">Expense</TableHead>
                <TableHead className="text-right">Input tax credit</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {api.data.items.map((x) => (
                <TableRow key={x.id}>
                  {canWrite ? (
                    <TableCell>
                      {x.status === 'draft' ? (
                        <input
                          type="checkbox"
                          aria-label={`Select ${x.description}`}
                          checked={picked.includes(x.id)}
                          onChange={(e) =>
                            setPicked(
                              e.target.checked
                                ? [...picked, x.id]
                                : picked.filter((id) => id !== x.id),
                            )
                          }
                        />
                      ) : null}
                    </TableCell>
                  ) : null}
                  <TableCell className="num">{x.expenseDate}</TableCell>
                  <TableCell className="font-medium">
                    {x.description}
                    {x.supplierName ? <span className="block t-meta">{x.supplierName}</span> : null}
                  </TableCell>
                  <TableCell>{x.categoryName}</TableCell>
                  <TableCell className="text-right">
                    <Money value={x.totalAmount} />
                  </TableCell>
                  <TableCell className="text-right">
                    <Money value={x.expenseAmount} />
                  </TableCell>
                  <TableCell className="text-right">
                    <Money value={x.itcAmount} />
                  </TableCell>
                  <TableCell>
                    <span className="flex flex-wrap gap-1">
                      <StatusBadge
                        tone={
                          x.status === 'posted'
                            ? 'positive'
                            : x.status === 'void'
                              ? 'neutral'
                              : 'info'
                        }
                      >
                        {x.status === 'posted' ? 'Posted' : x.status === 'void' ? 'Void' : 'Draft'}
                      </StatusBadge>
                      {x.reviewStatus === 'review_required' ? (
                        <StatusBadge tone="warning">Review required</StatusBadge>
                      ) : null}
                      {x.paidByType === 'unpaid' && x.status === 'posted' ? (
                        <StatusBadge tone="warning">Unpaid</StatusBadge>
                      ) : null}
                    </span>
                    {Number(x.personalAmount) > 0 ? (
                      <span className="block t-meta">Personal share {x.personalAmount}</span>
                    ) : null}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-1.5">
                      {x.status === 'draft' && canWrite ? (
                        <>
                          <Button size="sm" disabled={action.busy} onClick={() => post(x)}>
                            Post
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={action.busy}
                            onClick={() => del(x)}
                          >
                            Delete
                          </Button>
                        </>
                      ) : null}
                      {x.status === 'posted' &&
                      x.paidByType === 'unpaid' &&
                      Number(x.unpaidBalance) > 0 &&
                      canWrite ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            action.reset();
                            setDialog({ pay: x });
                          }}
                        >
                          Pay
                        </Button>
                      ) : null}
                      {x.status === 'posted' && canWrite ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            action.reset();
                            setDialog({ void: x });
                          }}
                        >
                          Void
                        </Button>
                      ) : null}
                      {x.reviewStatus === 'review_required' && canReview ? (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={action.busy}
                          onClick={() => review(x)}
                        >
                          Mark reviewed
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

      <FormDialog
        open={dialog === 'categorize'}
        onOpenChange={(o) => !o && setDialog(null)}
        title="Change category"
        description="Only drafts can be moved, and only to a category with the same meal treatment. Posted expenses are never changed."
      >
        <form onSubmit={submitCategorize} className="flex flex-col gap-4">
          <FormError message={action.error} />
          <p>
            You are about to move <strong>{picked.length}</strong> draft expense
            {picked.length === 1 ? '' : 's'}:
          </p>
          <ul className="t-meta max-h-32 list-disc overflow-auto pl-5">
            {(api.data?.items ?? [])
              .filter((x) => picked.includes(x.id))
              .map((x) => (
                <li key={x.id}>
                  {x.expenseDate} · {x.description} ({x.categoryName})
                </li>
              ))}
          </ul>
          <SelectField
            name="categoryId"
            label="New category *"
            required
            placeholder="Choose a category"
            options={(cats.data?.items ?? [])
              .filter((c) => c.status === 'active')
              .map((c) => ({ value: c.id, label: `${c.groupName}: ${c.name}` }))}
          />
          <FormActions busy={action.busy} submitLabel="Move expenses" />
        </form>
      </FormDialog>

      <FormDialog
        open={dialog === 'new'}
        onOpenChange={(o) => !o && setDialog(null)}
        title="New expense"
        wide
      >
        <form onSubmit={create} className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <FormError message={action.error} />
          </div>
          <TextField
            name="expenseDate"
            label="Date *"
            type="date"
            required
            defaultValue={todayIn(corp.timezone)}
          />
          <SelectField
            name="supplierId"
            label="Supplier"
            placeholder="No supplier"
            options={(suppliers.data?.items ?? []).map((s) => ({ value: s.id, label: s.name }))}
          />
          <TextField className="sm:col-span-2" name="description" label="Description *" required />
          <SelectField
            className="sm:col-span-2"
            name="categoryId"
            label="Category *"
            required
            placeholder="Choose a category"
            options={(cats.data?.items ?? [])
              .filter((c) => c.status === 'active')
              .map((c) => ({ value: c.id, label: `${c.groupName}: ${c.name}` }))}
          />
          <TextField
            name="amountBeforeTax"
            label="Amount before tax *"
            required
            inputMode="decimal"
          />
          <TextField
            name="taxAmount"
            label="GST/HST on the receipt"
            inputMode="decimal"
            defaultValue="0.00"
            hint="Leave 0 if none was charged."
          />
          <TextField
            name="businessUse"
            label="Business use %"
            inputMode="decimal"
            defaultValue="100"
            hint="Only the business share is an expense or a tax credit."
          />
          <SelectField
            name="classification"
            label="Type"
            options={[
              { value: 'operating', label: 'Operating expense' },
              { value: 'capital', label: 'Capital purchase (goes to the asset register)' },
            ]}
          />
          <SelectField
            className="sm:col-span-2"
            name="paidByType"
            label="Paid by *"
            required
            options={PAID_BY}
            value={paidBy}
            onChange={(e) => setPaidBy(e.target.value)}
          />
          {paidBy === 'bank_account' ? (
            <SelectField
              className="sm:col-span-2"
              name="paidByBankAccountId"
              label="Account *"
              required
              placeholder="Choose an account"
              options={bankOptions}
            />
          ) : null}
          {paidBy === 'shareholder' ? (
            <SelectField
              className="sm:col-span-2"
              name="paidByShareholderId"
              label="Shareholder who paid *"
              required
              placeholder="Choose a shareholder"
              options={holderOptions}
            />
          ) : null}
          {paidBy !== 'shareholder' ? (
            <SelectField
              name="chargedShareholderId"
              label="Charge any personal share to"
              placeholder="No one"
              options={holderOptions}
              hint="Used only if business use is under 100%."
            />
          ) : null}
          {paidBy !== 'shareholder' ? (
            <SelectField
              name="treatment"
              label="Personal share is"
              options={[
                { value: 'charge_shareholder', label: "Charged to the shareholder's loan" },
                {
                  value: 'corporation_bears_review',
                  label: 'Borne by the corporation (accountant review)',
                },
              ]}
            />
          ) : null}
          <AreaField className="sm:col-span-2" name="notes" label="Notes" />
          <div className="sm:col-span-2">
            <FormActions
              busy={action.busy}
              submitLabel="Save draft"
              onCancel={() => setDialog(null)}
            />
          </div>
        </form>
      </FormDialog>
      {dialog && typeof dialog === 'object' && 'pay' in dialog ? (
        <FormDialog
          open
          onOpenChange={(o) => !o && setDialog(null)}
          title="Pay this bill"
          description={`Unpaid balance ${dialog.pay.unpaidBalance}.`}
        >
          <form onSubmit={(e) => submitPay(e, dialog.pay)} className="flex flex-col gap-4">
            <FormError message={action.error} />
            <SelectField
              name="bankAccountId"
              label="Paid from *"
              required
              placeholder="Choose an account"
              options={bankOptions}
            />
            <TextField
              name="paymentDate"
              label="Date *"
              type="date"
              required
              defaultValue={todayIn(corp.timezone)}
            />
            <TextField
              name="amount"
              label="Amount *"
              required
              inputMode="decimal"
              defaultValue={dialog.pay.unpaidBalance}
            />
            <TextField name="reference" label="Reference" />
            <FormActions
              busy={action.busy}
              submitLabel="Record payment"
              onCancel={() => setDialog(null)}
            />
          </form>
        </FormDialog>
      ) : null}
      {dialog && typeof dialog === 'object' && 'void' in dialog ? (
        <FormDialog
          open
          onOpenChange={(o) => !o && setDialog(null)}
          title="Void this expense"
          description="A reversing entry is posted. A bill with a payment cannot be voided."
        >
          <form onSubmit={(e) => submitVoid(e, dialog.void)} className="flex flex-col gap-4">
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
              submitLabel="Void expense"
              onCancel={() => setDialog(null)}
            />
          </form>
        </FormDialog>
      ) : null}
    </div>
  );
}
