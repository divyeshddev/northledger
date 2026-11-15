'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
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
import { todayIn } from '@/components/finance/status';
import { Money } from '@/components/financial/money';
import { Alert } from '@/components/ui/alert';
import { StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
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
import {
  expectedNetPay,
  netPayMatches,
  payrollTotals,
  type PayrollItemInput,
  type PayrollWarning,
} from '@northledger/domain/compensation';
import { Money as Dec } from '@northledger/domain/money';
import { useCorporation } from '../../../use-corporation';
import { CalculatorNotice, RUN_STATUS } from '../../payroll';

type Line = Omit<PayrollItemInput, 'employeeId'> & { employeeId: string };
const FIELDS = [
  ['grossWages', 'Gross pay'],
  ['federalTax', 'Federal tax'],
  ['provincialTax', 'Provincial tax'],
  ['cpp', 'CPP'],
  ['cpp2', 'CPP2'],
  ['ei', 'EI'],
  ['otherDeductions', 'Other deductions'],
  ['netPay', 'Net pay'],
  ['employerCpp', 'Employer CPP'],
  ['employerEi', 'Employer EI'],
  ['employerBenefits', 'Employer benefits'],
] as const;
const blank = (employeeId: string): Line => ({
  employeeId,
  grossWages: '',
  federalTax: '0.00',
  provincialTax: '0.00',
  cpp: '0.00',
  cpp2: '0.00',
  ei: '0.00',
  otherDeductions: '0.00',
  netPay: '',
  employerCpp: '0.00',
  employerEi: '0.00',
  employerBenefits: '0.00',
});
const validMoney = (v: string) => /^\d{1,17}(\.\d{1,2})?$/.test(v);
const asInput = (l: Line): PayrollItemInput | null =>
  FIELDS.every(([k]) => validMoney(l[k])) ? l : null;

interface RunDetail {
  id: string;
  payPeriodStart: string;
  payPeriodEnd: string;
  paymentDate: string;
  status: string;
  notes: string | null;
  rowVersion: number;
  paidOn: string | null;
  settlementMethod: string | null;
  reverseReason: string | null;
  items: (Line & { employeeName: string | null; eiStatus: string; warnings: PayrollWarning[] })[];
  totals: ReturnType<typeof payrollTotals>;
}

export function RunEditor({ runId }: { runId: string }) {
  const corp = useCorporation();
  const router = useRouter();
  const isNew = runId === 'new';
  const run = useApi<RunDetail>(corp && !isNew ? corp.path(`/payroll-runs/${runId}`) : null);
  const emps = useApi<{
    items: { id: string; fullName: string; status: string; shareholderId: string | null }[];
  }>(corp ? corp.path('/employees') : null);
  const banks = useApi<{
    items: { id: string; name: string; status: string; accountType: string }[];
  }>(corp ? corp.path('/bank-accounts') : null);
  const action = useAction();
  const [lines, setLines] = React.useState<Line[]>([]);
  const [head, setHead] = React.useState({
    payPeriodStart: '',
    payPeriodEnd: '',
    paymentDate: '',
    notes: '',
  });
  const [loadedKey, setLoadedKey] = React.useState('');
  const [dialog, setDialog] = React.useState<'pay' | 'reverse' | null>(null);
  const [message, setMessage] = React.useState<string | null>(null);

  // load the stored run into the form once per version
  const key = run.data ? `${run.data.id}:${run.data.rowVersion}` : isNew ? 'new' : '';
  if (key && key !== loadedKey) {
    setLoadedKey(key);
    if (run.data) {
      setHead({
        payPeriodStart: run.data.payPeriodStart,
        payPeriodEnd: run.data.payPeriodEnd,
        paymentDate: run.data.paymentDate,
        notes: run.data.notes ?? '',
      });
      setLines(run.data.items.map((i) => ({ ...i })));
    } else {
      const today = todayIn(corp?.timezone);
      setHead({ payPeriodStart: today, payPeriodEnd: today, paymentDate: today, notes: '' });
    }
  }
  if (!corp) return null;
  const canWrite = corp.can('payroll.write');
  const canReview = corp.can('payroll.review');
  const status = run.data?.status ?? 'draft';
  const editable = canWrite && (isNew || status === 'draft' || status === 'reviewed');
  const active = (emps.data?.items ?? []).filter((e) => e.status === 'active');
  const nameOf = (id: string) => emps.data?.items.find((e) => e.id === id)?.fullName ?? 'Employee';
  const valid = lines.map(asInput);
  const live =
    valid.every((v) => v !== null) && lines.length > 0
      ? payrollTotals(valid as PayrollItemInput[])
      : null;
  const serverWarnings =
    run.data?.items.flatMap((i) => i.warnings.map((w) => ({ ...w, who: i.employeeName }))) ?? [];
  const blocked = serverWarnings.some((w) => w.blocksApproval);

  const set = (idx: number, k: keyof Line, v: string) =>
    setLines((ls) => ls.map((l, i) => (i === idx ? { ...l, [k]: v } : l)));

  async function save() {
    const body = {
      ...head,
      notes: head.notes,
      items: lines.map((l) => ({ ...l })),
      ...(run.data
        ? { expectedRowVersion: run.data.rowVersion }
        : { clientRequestId: crypto.randomUUID() }),
    };
    const res = await action.run(() =>
      isNew
        ? apiFetch<{ id: string }>('POST', corp!.path('/payroll-runs'), body)
        : apiFetch<{ id: string }>('PUT', corp!.path(`/payroll-runs/${runId}`), body),
    );
    if (res) {
      setMessage('Saved.');
      if (isNew) router.replace(`/payroll/runs/${res.id}`);
      else run.reload();
    }
  }
  async function post(path: string, body: unknown, done: string) {
    const ok = await action.run(() =>
      apiFetch('POST', corp!.path(`/payroll-runs/${runId}/${path}`), body),
    );
    if (ok) {
      setMessage(done);
      setDialog(null);
      run.reload();
    }
  }
  async function remove() {
    const ok = await action.run(() => apiFetch('DELETE', corp!.path(`/payroll-runs/${runId}`)));
    if (ok) router.replace('/payroll');
  }

  return (
    <div className="flex flex-col gap-6">
      <PageIntro
        title={isNew ? 'New payroll run' : 'Payroll run'}
        lead={
          <Link
            className="inline-flex min-h-6 items-center text-foreground underline"
            href="/payroll"
          >
            Back to payroll
          </Link>
        }
        actions={
          !isNew && run.data ? (
            <StatusBadge tone={RUN_STATUS[status]?.tone}>
              {RUN_STATUS[status]?.label ?? status}
            </StatusBadge>
          ) : null
        }
      />
      <CalculatorNotice />
      <LoadState
        loading={run.loading && !isNew}
        error={run.error}
        hasData={isNew || !!run.data}
        onRetry={run.reload}
      >
        {message ? (
          <Alert tone="info" role="status">
            {message}
          </Alert>
        ) : null}
        <FormError message={action.error} />
        {serverWarnings.length > 0 ? (
          <Alert tone="warning" role="status">
            <ul className="list-disc pl-5">
              {serverWarnings.map((w, i) => (
                <li key={i}>
                  <strong>{w.who}:</strong> {w.message}
                </li>
              ))}
            </ul>
          </Alert>
        ) : null}
        <div className="grid gap-4 md:grid-cols-3">
          <TextField
            name="payPeriodStart"
            label="Pay period starts"
            type="date"
            value={head.payPeriodStart}
            disabled={!editable}
            onChange={(e) => setHead({ ...head, payPeriodStart: e.target.value })}
            error={action.fields.payPeriodStart}
          />
          <TextField
            name="payPeriodEnd"
            label="Pay period ends"
            type="date"
            value={head.payPeriodEnd}
            disabled={!editable}
            onChange={(e) => setHead({ ...head, payPeriodEnd: e.target.value })}
            error={action.fields.payPeriodEnd}
          />
          <TextField
            name="paymentDate"
            label="Payment date"
            type="date"
            value={head.paymentDate}
            disabled={!editable}
            onChange={(e) => setHead({ ...head, paymentDate: e.target.value })}
            hint="Payroll is reported for the year it is paid."
            error={action.fields.paymentDate}
          />
        </div>

        <div
          className="overflow-x-auto rounded-md border border-border"
          role="region"
          aria-label="Payroll amounts by employee"
          tabIndex={0}
        >
          <table className="w-full min-w-[1100px] text-sm">
            <caption className="sr-only">Amounts for each employee, entered by hand</caption>
            <thead>
              <tr className="border-b border-border text-left">
                <th scope="col" className="px-2 py-2">
                  Employee
                </th>
                {FIELDS.map(([k, label]) => (
                  <th key={k} scope="col" className="px-2 py-2 text-right">
                    {label}
                  </th>
                ))}
                <th scope="col" className="px-2 py-2">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {lines.map((l, idx) => {
                const inp = asInput(l);
                const mismatch = inp && !netPayMatches(inp);
                return (
                  <tr key={idx} className="border-b border-border align-top">
                    <td className="px-2 py-2">
                      {editable ? (
                        <select
                          aria-label={`Employee for line ${idx + 1}`}
                          className={cn(inputClasses, 'w-44')}
                          value={l.employeeId}
                          onChange={(e) => set(idx, 'employeeId', e.target.value)}
                        >
                          {active.map((e) => (
                            <option key={e.id} value={e.id}>
                              {e.fullName}
                            </option>
                          ))}
                        </select>
                      ) : (
                        nameOf(l.employeeId)
                      )}
                    </td>
                    {FIELDS.map(([k, label]) => (
                      <td key={k} className="px-1 py-2">
                        {editable ? (
                          <input
                            aria-label={`${label}, ${nameOf(l.employeeId)}`}
                            inputMode="decimal"
                            className={cn(inputClasses, 'w-28 text-right')}
                            value={l[k]}
                            onChange={(e) => set(idx, k, e.target.value.trim())}
                            aria-invalid={k === 'netPay' && mismatch ? true : undefined}
                          />
                        ) : (
                          <div className="text-right">
                            <Money value={l[k]} />
                          </div>
                        )}
                        {k === 'netPay' && mismatch && inp ? (
                          <p className="t-meta text-right">
                            Gross less deductions is {expectedNetPay(inp).toString()}
                          </p>
                        ) : null}
                      </td>
                    ))}
                    <td className="px-2 py-2">
                      {editable ? (
                        <div className="flex flex-col gap-1">
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={!inp && !validMoney(l.grossWages)}
                            onClick={() => {
                              const partial = { ...l, netPay: '0.00' };
                              const p = asInput(partial);
                              if (p) set(idx, 'netPay', expectedNetPay(p).toString());
                            }}
                          >
                            Net = gross less deductions
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setLines((ls) => ls.filter((_, i) => i !== idx))}
                          >
                            Remove
                          </Button>
                        </div>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {editable ? (
          <div>
            <Button
              variant="outline"
              onClick={() => setLines((ls) => [...ls, blank(active[0]?.id ?? '')])}
              disabled={active.length === 0}
            >
              Add an employee line
            </Button>
            {active.length === 0 ? (
              <span className="t-meta"> Add an employee on the Payroll page first.</span>
            ) : null}
          </div>
        ) : null}

        {live ? (
          <Table label="Totals of this run">
            <TableHeader>
              <TableRow>
                <TableHead>Totals</TableHead>
                <TableHead className="text-right">Gross</TableHead>
                <TableHead className="text-right">Deductions</TableHead>
                <TableHead className="text-right">Net pay</TableHead>
                <TableHead className="text-right">Employer cost</TableHead>
                <TableHead className="text-right">Total payroll cost</TableHead>
                <TableHead className="text-right">Owed to the CRA</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow>
                <TableCell>
                  {lines.length} line{lines.length === 1 ? '' : 's'}
                </TableCell>
                <TableCell className="text-right">
                  <Money value={live.gross} />
                </TableCell>
                <TableCell className="text-right">
                  <Money value={live.employeeDeductions} />
                </TableCell>
                <TableCell className="text-right">
                  <Money value={live.net} />
                </TableCell>
                <TableCell className="text-right">
                  <Money value={live.employerCost} />
                </TableCell>
                <TableCell className="text-right">
                  <Money value={live.totalPayrollCost} />
                </TableCell>
                <TableCell className="text-right">
                  <Money
                    value={Dec.parse(live.craSourceDeductions)
                      .add(Dec.parse(live.craEmployer))
                      .toString()}
                  />
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        ) : null}
        <p className="t-meta">
          “Owed to the CRA” is income tax, CPP and EI withheld plus the employer CPP and EI. Other
          deductions and employer benefits are not CRA money: they are held as accrued liabilities.
        </p>
        <AreaField
          name="notes"
          label="Notes"
          value={head.notes}
          disabled={!editable}
          onChange={(e) => setHead({ ...head, notes: e.target.value })}
        />

        <div className="flex flex-wrap gap-2">
          {editable ? (
            <Button onClick={save} disabled={action.busy || lines.length === 0}>
              {action.busy ? 'Saving…' : 'Save run'}
            </Button>
          ) : null}
          {!isNew && status === 'draft' && canReview ? (
            <Button
              variant="outline"
              onClick={() => post('review', {}, 'Marked reviewed.')}
              disabled={action.busy}
            >
              Mark reviewed
            </Button>
          ) : null}
          {!isNew && (status === 'draft' || status === 'reviewed') && canWrite ? (
            <Button
              onClick={() =>
                post(
                  'approve',
                  { expectedRowVersion: run.data?.rowVersion },
                  'Approved and recorded in the books.',
                )
              }
              disabled={action.busy || blocked}
            >
              Approve and record
            </Button>
          ) : null}
          {!isNew && status === 'approved' && canWrite ? (
            <Button
              onClick={() => {
                action.reset();
                setDialog('pay');
              }}
            >
              Record net pay as paid
            </Button>
          ) : null}
          {!isNew && (status === 'approved' || status === 'paid') && canWrite ? (
            <Button
              variant="outline"
              onClick={() => {
                action.reset();
                setDialog('reverse');
              }}
            >
              Reverse this run
            </Button>
          ) : null}
          {!isNew && status === 'draft' && canWrite ? (
            <Button variant="outline" onClick={remove} disabled={action.busy}>
              Delete draft
            </Button>
          ) : null}
        </div>
        {!isNew && (status === 'draft' || status === 'reviewed') && blocked ? (
          <p className="t-meta">
            A run cannot be approved while net pay differs from gross pay less the deductions: the
            books would not balance.
          </p>
        ) : null}
        {run.data?.status === 'reversed' ? (
          <p className="text-sm">Reversed: {run.data.reverseReason}</p>
        ) : null}
      </LoadState>

      {dialog === 'pay' ? (
        <FormDialog
          open
          onOpenChange={(o) => !o && setDialog(null)}
          title="Record net pay as paid"
          description="Choose how the net pay was settled."
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const v = formValues(e.currentTarget);
              void post(
                'pay',
                {
                  paidOn: v.paidOn,
                  method: v.method,
                  bankAccountId: v.method === 'bank_account' ? v.bankAccountId : '',
                },
                'Net pay recorded as paid.',
              );
            }}
            className="flex flex-col gap-4"
          >
            <FormError message={action.error} />
            <TextField
              name="paidOn"
              label="Date paid *"
              type="date"
              required
              defaultValue={run.data?.paymentDate ?? todayIn(corp.timezone)}
            />
            <SelectField
              name="method"
              label="Settled by *"
              defaultValue="bank_account"
              options={[
                { value: 'bank_account', label: 'Bank payment' },
                {
                  value: 'shareholder_loan',
                  label:
                    'Credited to the shareholder loan (every employee on the run must be a shareholder)',
                },
              ]}
            />
            <SelectField
              name="bankAccountId"
              label="Bank account (for a bank payment)"
              placeholder="Choose an account"
              options={(banks.data?.items ?? [])
                .filter(
                  (b) =>
                    b.status === 'active' &&
                    !['credit_card', 'line_of_credit'].includes(b.accountType),
                )
                .map((b) => ({ value: b.id, label: b.name }))}
            />
            <FormActions busy={action.busy} submitLabel="Record" onCancel={() => setDialog(null)} />
          </form>
        </FormDialog>
      ) : null}
      {dialog === 'reverse' ? (
        <FormDialog
          open
          onOpenChange={(o) => !o && setDialog(null)}
          title="Reverse this payroll run"
          description="The books are corrected by an opposite entry dated in an open month; nothing is deleted. If a remittance for this run was already recorded, the amounts owed to the CRA will show as overpaid (a debit): tell your accountant. Enter a new run if the payroll was real."
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const v = formValues(e.currentTarget);
              void post('reverse', { reverseDate: v.reverseDate, reason: v.reason }, 'Reversed.');
            }}
            className="flex flex-col gap-4"
          >
            <FormError message={action.error} />
            <TextField
              name="reverseDate"
              label="Reversal date *"
              type="date"
              required
              defaultValue={todayIn(corp.timezone)}
            />
            <AreaField name="reason" label="Reason *" required />
            <FormActions
              busy={action.busy}
              submitLabel="Reverse the run"
              onCancel={() => setDialog(null)}
            />
          </form>
        </FormDialog>
      ) : null}
    </div>
  );
}
