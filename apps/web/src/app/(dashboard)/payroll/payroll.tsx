'use client';

import * as React from 'react';
import Link from 'next/link';
import { UserRoundCog } from 'lucide-react';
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { apiFetch } from '@/lib/api-fetch';
import { useAction, useApi } from '@/lib/use-api';
import { PAYROLL_CALCULATOR_URL } from '@northledger/domain/compensation';
import { Money as Dec } from '@northledger/domain/money';
import { useCorporation } from '../use-corporation';
import { Advisories } from '../year-end/advisories';

interface Employee {
  id: string;
  fullName: string;
  email: string | null;
  employmentType: string;
  roleTitle: string | null;
  provinceOfEmployment: string;
  payFrequency: string;
  compensationArrangement: string;
  startDate: string | null;
  endDate: string | null;
  shareholderId: string | null;
  status: string;
}
interface RunRow {
  id: string;
  payPeriodStart: string;
  payPeriodEnd: string;
  paymentDate: string;
  status: string;
  totals: { totalGross: string; totalNet: string; totalPayrollCost: string } | null;
}
interface Windows {
  windows: {
    windowStart: string;
    windowEnd: string;
    dueDate: string | null;
    note: string | null;
    remitterType: string | null;
    owedDeductions: string;
    owedEmployer: string;
    outstandingDeductions: string;
    outstandingEmployer: string;
  }[];
  remittances: {
    id: string;
    windowStart: string;
    windowEnd: string;
    paymentDate: string;
    deductionsAmount: string;
    employerAmount: string;
    reference: string | null;
  }[];
  estimateNotice: string;
}
interface Ytd {
  items: {
    employeeId: string;
    fullName: string;
    taxYear: number;
    grossWages: string;
    federalTax: string;
    provincialTax: string;
    cpp: string;
    cpp2: string;
    ei: string;
    netPay: string;
    employerCpp: string;
    employerEi: string;
  }[];
}

export const RUN_STATUS: Record<
  string,
  { label: string; tone: 'neutral' | 'info' | 'positive' | 'warning' }
> = {
  draft: { label: 'Draft', tone: 'neutral' },
  reviewed: { label: 'Reviewed', tone: 'info' },
  approved: { label: 'Approved', tone: 'warning' },
  paid: { label: 'Paid', tone: 'positive' },
  reversed: { label: 'Reversed', tone: 'neutral' },
};

const add = (...v: string[]) => Dec.sum(v.map((x) => Dec.parse(x))).toString();

export function CalculatorNotice() {
  return (
    <Alert tone="info" role="status">
      NorthLedger records payroll; it does not calculate it. Work out income tax, CPP, EI and net
      pay with the{' '}
      <a
        className="underline"
        href={PAYROLL_CALCULATOR_URL}
        target="_blank"
        rel="noreferrer noopener"
      >
        CRA payroll deductions online calculator
      </a>{' '}
      and enter the amounts. Warnings on this page compare what you entered; they never change it.
    </Alert>
  );
}

export function Payroll() {
  const corp = useCorporation();
  const runs = useApi<{ items: RunRow[] }>(corp ? corp.path('/payroll-runs') : null);
  const emps = useApi<{ items: Employee[] }>(corp ? corp.path('/employees') : null);
  const rem = useApi<Windows>(corp ? corp.path('/payroll-remittances') : null);
  const ytd = useApi<Ytd>(corp ? corp.path('/payroll-ytd') : null);
  const banks = useApi<{
    items: { id: string; name: string; status: string; accountType: string }[];
  }>(corp ? corp.path('/bank-accounts') : null);
  const holders = useApi<{ items: { id: string; name: string; status: string }[] }>(
    corp ? corp.path('/shareholders') : null,
  );
  const [empDialog, setEmpDialog] = React.useState<Employee | 'new' | null>(null);
  const [profileFor, setProfileFor] = React.useState<Employee | null>(null);
  const [eiFor, setEiFor] = React.useState<Employee | null>(null);
  const detail = useApi<{
    profiles: {
      effectiveTo: string | null;
      annualSalary: string | null;
      hourlyRate: string | null;
      ownershipPercentage: string | null;
      eiEligibilityStatus: string;
      eiReviewReason: string | null;
    }[];
  }>(corp && (profileFor || eiFor) ? corp.path(`/employees/${(profileFor ?? eiFor)!.id}`) : null);
  // useApi keeps the previous response while a new one loads: never prefill from it
  const openProfile = detail.loading
    ? undefined
    : detail.data?.profiles.find((p) => p.effectiveTo === null);
  const [remitFor, setRemitFor] = React.useState<Windows['windows'][number] | null>(null);
  const action = useAction();
  if (!corp) return null;
  const canWrite = corp.can('payroll.write');

  async function saveEmployee(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = formValues(e.currentTarget);
    const body = {
      fullName: v.fullName,
      email: v.email ?? '',
      employmentType: v.employmentType,
      roleTitle: v.roleTitle ?? '',
      provinceOfEmployment: v.provinceOfEmployment,
      payFrequency: v.payFrequency,
      compensationArrangement: v.compensationArrangement,
      startDate: v.startDate || null,
      endDate: v.endDate || null,
      shareholderId: v.shareholderId ?? '',
      status: v.status ?? 'active',
      notes: v.notes ?? '',
    };
    const edit = empDialog && empDialog !== 'new' ? empDialog : null;
    const ok = await action.run(() =>
      edit
        ? apiFetch('PUT', corp!.path(`/employees/${edit.id}`), body)
        : apiFetch('POST', corp!.path('/employees'), body),
    );
    if (ok) {
      setEmpDialog(null);
      emps.reload();
    }
  }
  async function saveProfile(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = formValues(e.currentTarget);
    const path = corp!.path(`/employees/${profileFor!.id}/profile`);
    const ok = await action.run(() =>
      apiFetch('POST', path, {
        effectiveFrom: v.effectiveFrom,
        annualSalary: v.annualSalary ?? '',
        hourlyRate: v.hourlyRate ?? '',
        ownershipPercentage: v.ownershipPercentage ?? '',
        eiEligibilityStatus: v.eiEligibilityStatus,
        eiReviewReason: v.eiReviewReason ?? '',
      }),
    );
    if (ok) setProfileFor(null);
  }
  async function saveEi(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = formValues(e.currentTarget);
    const path = corp!.path(`/employees/${eiFor!.id}/ei-review`);
    const ok = await action.run(() =>
      apiFetch('POST', path, { status: v.status, reason: v.reason ?? '' }),
    );
    if (ok) setEiFor(null);
  }
  async function remit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = formValues(e.currentTarget);
    const ok = await action.run(() =>
      apiFetch('POST', corp!.path('/payroll-remittances'), {
        windowStart: remitFor!.windowStart,
        windowEnd: remitFor!.windowEnd,
        paymentDate: v.paymentDate,
        bankAccountId: v.bankAccountId,
        deductionsAmount: v.deductionsAmount,
        employerAmount: v.employerAmount,
        reference: v.reference ?? '',
        clientRequestId: newId(),
      }),
    );
    if (ok) {
      setRemitFor(null);
      rem.reload();
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <PageIntro
        title="Payroll"
        lead="Record the payroll you run: what was paid, what was withheld, what the corporation owes the CRA and what it has remitted. Salary is kept apart from dividends."
        actions={
          canWrite ? (
            <Button asChild>
              <Link href="/payroll/runs/new">New payroll run</Link>
            </Button>
          ) : null
        }
      />
      <CalculatorNotice />
      <Advisories only="personal_services_business" />
      <Tabs defaultValue="runs">
        <TabsList>
          <TabsTrigger value="runs">Runs</TabsTrigger>
          <TabsTrigger value="employees">Employees</TabsTrigger>
          <TabsTrigger value="remittances">Remittances</TabsTrigger>
          <TabsTrigger value="ytd">Year to date</TabsTrigger>
        </TabsList>

        <TabsContent value="runs" className="pt-4">
          <LoadState
            loading={runs.loading}
            error={runs.error}
            hasData={!!runs.data}
            onRetry={runs.reload}
          >
            {runs.data && runs.data.items.length === 0 ? (
              <EmptyState
                icon={<UserRoundCog aria-hidden />}
                title="No payroll runs yet"
                description="Add your employees, then enter a run with the amounts from the CRA calculator."
              />
            ) : runs.data ? (
              <Table label="Payroll runs">
                <TableHeader>
                  <TableRow>
                    <TableHead>Pay period</TableHead>
                    <TableHead>Payment date</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Gross</TableHead>
                    <TableHead className="text-right">Net pay</TableHead>
                    <TableHead className="text-right">Total cost</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {runs.data.items.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell>
                        <Link className="underline" href={`/payroll/runs/${r.id}`}>
                          {r.payPeriodStart} to {r.payPeriodEnd}
                        </Link>
                      </TableCell>
                      <TableCell className="num">{r.paymentDate}</TableCell>
                      <TableCell>
                        <StatusBadge tone={RUN_STATUS[r.status]?.tone}>
                          {RUN_STATUS[r.status]?.label ?? r.status}
                        </StatusBadge>
                      </TableCell>
                      <TableCell className="text-right">
                        {r.totals ? <Money value={r.totals.totalGross} /> : ''}
                      </TableCell>
                      <TableCell className="text-right">
                        {r.totals ? <Money value={r.totals.totalNet} /> : ''}
                      </TableCell>
                      <TableCell className="text-right">
                        {r.totals ? <Money value={r.totals.totalPayrollCost} /> : ''}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : null}
          </LoadState>
        </TabsContent>

        <TabsContent value="employees" className="flex flex-col gap-4 pt-4">
          {canWrite ? (
            <div>
              <Button
                variant="outline"
                onClick={() => {
                  action.reset();
                  setEmpDialog('new');
                }}
              >
                Add an employee
              </Button>
            </div>
          ) : null}
          <p className="t-meta">
            No Social Insurance Number is stored. Whether an employee, including a shareholder, pays
            EI is a reviewable field: nothing is assumed either way.
          </p>
          <LoadState
            loading={emps.loading}
            error={emps.error}
            hasData={!!emps.data}
            onRetry={emps.reload}
          >
            {emps.data && emps.data.items.length === 0 ? (
              <EmptyState
                icon={<UserRoundCog aria-hidden />}
                title="No employees yet"
                description="Add the people you pay through payroll, including yourself if you take a salary."
              />
            ) : emps.data ? (
              <Table label="Employees">
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead>Province</TableHead>
                    <TableHead>Pay</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>
                      <span className="sr-only">Actions</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {emps.data.items.map((e) => (
                    <TableRow key={e.id}>
                      <TableCell>
                        {e.fullName}
                        {e.shareholderId ? <span className="t-meta"> · shareholder</span> : null}
                      </TableCell>
                      <TableCell>{e.provinceOfEmployment}</TableCell>
                      <TableCell>
                        {e.payFrequency.replace('_', '-')}, {e.compensationArrangement}
                      </TableCell>
                      <TableCell>
                        <StatusBadge tone={e.status === 'active' ? 'positive' : 'neutral'}>
                          {e.status === 'active' ? 'Active' : 'Archived'}
                        </StatusBadge>
                      </TableCell>
                      <TableCell className="text-right">
                        {canWrite ? (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              action.reset();
                              setProfileFor(e);
                            }}
                          >
                            Pay profile and EI
                          </Button>
                        ) : null}{' '}
                        {corp.can('payroll.review') ? (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              action.reset();
                              setEiFor(e);
                            }}
                          >
                            Review EI
                          </Button>
                        ) : null}{' '}
                        {canWrite ? (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              action.reset();
                              setEmpDialog(e);
                            }}
                          >
                            Edit
                          </Button>
                        ) : null}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : null}
          </LoadState>
        </TabsContent>

        <TabsContent value="remittances" className="flex flex-col gap-4 pt-4">
          <Alert tone="warning" role="status">
            {rem.data?.estimateNotice ??
              'Due dates come from versioned rules that no CPA has validated. Weekends and holidays are not applied: confirm every date with the CRA.'}
          </Alert>
          <LoadState
            loading={rem.loading}
            error={rem.error}
            hasData={!!rem.data}
            onRetry={rem.reload}
          >
            {rem.data && rem.data.windows.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Nothing is owed to the CRA from payroll yet. Approve a run and the amounts appear
                here.
              </p>
            ) : rem.data ? (
              <Table label="Payroll amounts owed to the CRA">
                <TableHeader>
                  <TableRow>
                    <TableHead>Pay dates in</TableHead>
                    <TableHead>Due (confirm)</TableHead>
                    <TableHead className="text-right">Owed: withheld</TableHead>
                    <TableHead className="text-right">Owed: employer</TableHead>
                    <TableHead className="text-right">Still to remit</TableHead>
                    <TableHead>
                      <span className="sr-only">Actions</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rem.data.windows.map((w) => {
                    const left = add(w.outstandingDeductions, w.outstandingEmployer);
                    return (
                      <TableRow key={w.windowStart + w.windowEnd}>
                        <TableCell className="num">
                          {w.windowStart} to {w.windowEnd}
                        </TableCell>
                        <TableCell>
                          {w.dueDate ?? 'Not calculated'}
                          {w.note ? <p className="t-meta">{w.note}</p> : null}
                        </TableCell>
                        <TableCell className="text-right">
                          <Money value={w.owedDeductions} />
                        </TableCell>
                        <TableCell className="text-right">
                          <Money value={w.owedEmployer} />
                        </TableCell>
                        <TableCell className="text-right">
                          <Money value={left} />
                        </TableCell>
                        <TableCell className="text-right">
                          {canWrite && Dec.parse(left).isPositive() ? (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                action.reset();
                                setRemitFor(w);
                              }}
                            >
                              Record a remittance
                            </Button>
                          ) : null}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            ) : null}
            {rem.data && rem.data.remittances.length > 0 ? (
              <>
                <h2 className="t-section-title mt-4">Remittances recorded</h2>
                <Table label="Remittances recorded">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Paid</TableHead>
                      <TableHead>For pay dates</TableHead>
                      <TableHead className="text-right">Withheld</TableHead>
                      <TableHead className="text-right">Employer</TableHead>
                      <TableHead>Reference</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rem.data.remittances.map((r) => (
                      <TableRow key={r.id}>
                        <TableCell className="num">{r.paymentDate}</TableCell>
                        <TableCell className="num">
                          {r.windowStart} to {r.windowEnd}
                        </TableCell>
                        <TableCell className="text-right">
                          <Money value={r.deductionsAmount} />
                        </TableCell>
                        <TableCell className="text-right">
                          <Money value={r.employerAmount} />
                        </TableCell>
                        <TableCell>{r.reference ?? ''}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </>
            ) : null}
          </LoadState>
        </TabsContent>

        <TabsContent value="ytd" className="pt-4">
          <LoadState
            loading={ytd.loading}
            error={ytd.error}
            hasData={!!ytd.data}
            onRetry={ytd.reload}
          >
            {ytd.data && ytd.data.items.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Year-to-date totals appear once a run is approved. They count approved and paid runs
                by the year of the payment date.
              </p>
            ) : ytd.data ? (
              <Table label="Year-to-date payroll totals">
                <TableHeader>
                  <TableRow>
                    <TableHead>Employee</TableHead>
                    <TableHead>Year</TableHead>
                    <TableHead className="text-right">Gross</TableHead>
                    <TableHead className="text-right">Income tax</TableHead>
                    <TableHead className="text-right">CPP and CPP2</TableHead>
                    <TableHead className="text-right">EI</TableHead>
                    <TableHead className="text-right">Net pay</TableHead>
                    <TableHead className="text-right">Employer CPP and EI</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {ytd.data.items.map((y) => (
                    <TableRow key={y.employeeId + y.taxYear}>
                      <TableCell>{y.fullName}</TableCell>
                      <TableCell>{y.taxYear}</TableCell>
                      <TableCell className="text-right">
                        <Money value={y.grossWages} />
                      </TableCell>
                      <TableCell className="text-right">
                        <Money value={add(y.federalTax, y.provincialTax)} />
                      </TableCell>
                      <TableCell className="text-right">
                        <Money value={add(y.cpp, y.cpp2)} />
                      </TableCell>
                      <TableCell className="text-right">
                        <Money value={y.ei} />
                      </TableCell>
                      <TableCell className="text-right">
                        <Money value={y.netPay} />
                      </TableCell>
                      <TableCell className="text-right">
                        <Money value={add(y.employerCpp, y.employerEi)} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : null}
          </LoadState>
        </TabsContent>
      </Tabs>

      {empDialog ? (
        <FormDialog
          open
          onOpenChange={(o) => !o && setEmpDialog(null)}
          title={empDialog === 'new' ? 'Add an employee' : 'Edit employee'}
          wide
        >
          <form onSubmit={saveEmployee} className="flex flex-col gap-4">
            <FormError message={action.error} />
            {(() => {
              const e = empDialog === 'new' ? null : empDialog;
              return (
                <>
                  <div className="grid gap-4 md:grid-cols-2">
                    <TextField
                      name="fullName"
                      label="Full name *"
                      required
                      defaultValue={e?.fullName ?? ''}
                      error={action.fields.fullName}
                    />
                    <TextField
                      name="email"
                      label="Email"
                      type="email"
                      defaultValue={e?.email ?? ''}
                      error={action.fields.email}
                    />
                    <SelectField
                      name="provinceOfEmployment"
                      label="Province of employment *"
                      required
                      defaultValue={e?.provinceOfEmployment ?? 'ON'}
                      options={[
                        'AB',
                        'BC',
                        'MB',
                        'NB',
                        'NL',
                        'NS',
                        'NT',
                        'NU',
                        'ON',
                        'PE',
                        'QC',
                        'SK',
                        'YT',
                      ].map((p) => ({ value: p, label: p }))}
                    />
                    <TextField name="roleTitle" label="Role" defaultValue={e?.roleTitle ?? ''} />
                    <SelectField
                      name="employmentType"
                      label="Employment type"
                      defaultValue={e?.employmentType ?? 'full_time'}
                      options={[
                        { value: 'full_time', label: 'Full time' },
                        { value: 'part_time', label: 'Part time' },
                        { value: 'casual', label: 'Casual' },
                        { value: 'other', label: 'Other' },
                      ]}
                    />
                    <SelectField
                      name="payFrequency"
                      label="Pay frequency"
                      defaultValue={e?.payFrequency ?? 'monthly'}
                      options={[
                        { value: 'weekly', label: 'Weekly' },
                        { value: 'biweekly', label: 'Every two weeks' },
                        { value: 'semi_monthly', label: 'Twice a month' },
                        { value: 'monthly', label: 'Monthly' },
                        { value: 'other', label: 'Other' },
                      ]}
                    />
                    <SelectField
                      name="compensationArrangement"
                      label="Paid by"
                      defaultValue={e?.compensationArrangement ?? 'salary'}
                      options={[
                        { value: 'salary', label: 'Salary' },
                        { value: 'hourly', label: 'Hourly' },
                        { value: 'other', label: 'Other' },
                      ]}
                    />
                    <SelectField
                      name="shareholderId"
                      label="Is also a shareholder"
                      defaultValue={e?.shareholderId ?? ''}
                      placeholder="No"
                      options={(holders.data?.items ?? [])
                        .filter((h) => h.status === 'active')
                        .map((h) => ({ value: h.id, label: h.name }))}
                    />
                    <TextField
                      name="startDate"
                      label="Start date"
                      type="date"
                      defaultValue={e?.startDate ?? ''}
                    />
                    <TextField
                      name="endDate"
                      label="End date"
                      type="date"
                      defaultValue={e?.endDate ?? ''}
                    />
                    {e ? (
                      <SelectField
                        name="status"
                        label="Status"
                        defaultValue={e.status}
                        options={[
                          { value: 'active', label: 'Active' },
                          { value: 'archived', label: 'Archived' },
                        ]}
                      />
                    ) : null}
                  </div>
                  <AreaField name="notes" label="Notes" defaultValue="" />
                </>
              );
            })()}
            <FormActions
              busy={action.busy}
              submitLabel="Save"
              onCancel={() => setEmpDialog(null)}
            />
          </form>
        </FormDialog>
      ) : null}

      {profileFor ? (
        <FormDialog
          open
          onOpenChange={(o) => !o && setProfileFor(null)}
          title={`Pay profile: ${profileFor.fullName}`}
          description="Salary details and the EI eligibility review. A new profile takes effect from the date you give; earlier ones are kept."
          wide
        >
          <form
            key={`${(profileFor ?? eiFor)?.id}-${detail.loading ? 'loading' : 'loaded'}`}
            onSubmit={saveProfile}
            className="flex flex-col gap-4"
          >
            <FormError message={action.error} />
            {detail.loading ? <p className="t-meta">Loading the current profile…</p> : null}
            <div className="grid gap-4 md:grid-cols-2">
              <TextField
                name="effectiveFrom"
                label="Effective from *"
                type="date"
                required
                defaultValue={todayIn(corp.timezone)}
                error={action.fields.effectiveFrom}
              />
              <TextField
                name="annualSalary"
                label="Annual salary"
                inputMode="decimal"
                defaultValue={openProfile?.annualSalary ?? ''}
              />
              <TextField
                name="hourlyRate"
                label="Hourly rate"
                inputMode="decimal"
                defaultValue={openProfile?.hourlyRate ?? ''}
              />
              <TextField
                name="ownershipPercentage"
                label="Ownership percentage"
                inputMode="decimal"
                defaultValue={openProfile?.ownershipPercentage ?? ''}
                hint="Entered for the EI review only."
              />
            </div>
            <SelectField
              name="eiEligibilityStatus"
              label="EI eligibility review"
              defaultValue={openProfile?.eiEligibilityStatus ?? 'unreviewed'}
              options={[
                { value: 'unreviewed', label: 'Not reviewed yet (nothing is assumed)' },
                { value: 'insurable', label: 'Insurable: EI applies' },
                { value: 'not_insurable', label: 'Not insurable: EI does not apply' },
              ]}
            />
            <AreaField
              name="eiReviewReason"
              label="Reason for the EI decision"
              defaultValue={openProfile?.eiReviewReason ?? ''}
              hint="Required when you record a decision. Ask your accountant if you are not sure."
              error={action.fields.eiReviewReason}
            />
            <FormActions
              busy={action.busy || detail.loading}
              submitLabel="Save profile"
              onCancel={() => setProfileFor(null)}
            />
          </form>
        </FormDialog>
      ) : null}

      {eiFor ? (
        <FormDialog
          open
          onOpenChange={(o) => !o && setEiFor(null)}
          title={`EI eligibility: ${eiFor.fullName}`}
          description="Record whether this person's employment is insurable, and why. Nothing is assumed either way, including for a shareholder."
        >
          <form
            key={`${(profileFor ?? eiFor)?.id}-${detail.loading ? 'loading' : 'loaded'}`}
            onSubmit={saveEi}
            className="flex flex-col gap-4"
          >
            <FormError message={action.error} />
            <p className="text-sm">
              Currently:{' '}
              {{
                unreviewed: 'not reviewed',
                insurable: 'insurable',
                not_insurable: 'not insurable',
              }[openProfile?.eiEligibilityStatus ?? 'unreviewed'] ?? 'not reviewed'}
              {openProfile?.eiReviewReason ? ` (${openProfile.eiReviewReason})` : ''}
            </p>
            <SelectField
              name="status"
              label="Decision *"
              required
              defaultValue={
                openProfile?.eiEligibilityStatus === 'unreviewed'
                  ? ''
                  : (openProfile?.eiEligibilityStatus ?? '')
              }
              placeholder="Choose"
              options={[
                { value: 'insurable', label: 'Insurable: EI applies' },
                { value: 'not_insurable', label: 'Not insurable: EI does not apply' },
              ]}
            />
            <AreaField name="reason" label="Reason *" required error={action.fields.reason} />
            <FormActions
              busy={action.busy || detail.loading}
              submitLabel="Record the decision"
              onCancel={() => setEiFor(null)}
            />
          </form>
        </FormDialog>
      ) : null}

      {remitFor ? (
        <FormDialog
          open
          onOpenChange={(o) => !o && setRemitFor(null)}
          title="Record a payroll remittance"
          description={`For pay dates ${remitFor.windowStart} to ${remitFor.windowEnd}. Enter what you actually paid the CRA.`}
        >
          <form onSubmit={remit} className="flex flex-col gap-4">
            <FormError message={action.error} />
            <TextField
              name="paymentDate"
              label="Date paid *"
              type="date"
              required
              defaultValue={todayIn(corp.timezone)}
            />
            <SelectField
              name="bankAccountId"
              label="Paid from *"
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
              name="deductionsAmount"
              label="Withheld from employees *"
              required
              inputMode="decimal"
              defaultValue={remitFor.outstandingDeductions}
              hint="Income tax, CPP and EI withheld."
              error={action.fields.deductionsAmount}
            />
            <TextField
              name="employerAmount"
              label="Employer share *"
              required
              inputMode="decimal"
              defaultValue={remitFor.outstandingEmployer}
              hint="Employer CPP and EI."
              error={action.fields.employerAmount}
            />
            <TextField name="reference" label="Reference" />
            <FormActions
              busy={action.busy}
              submitLabel="Record"
              onCancel={() => setRemitFor(null)}
            />
          </form>
        </FormDialog>
      ) : null}
    </div>
  );
}
