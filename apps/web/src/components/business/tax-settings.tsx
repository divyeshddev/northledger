'use client';

import * as React from 'react';
import {
  CheckField,
  FormActions,
  FormError,
  SelectField,
  TextField,
  formValues,
} from '@/components/data/forms';
import { LoadState } from '@/components/data/state';
import { Alert } from '@/components/ui/alert';
import { StatusBadge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { apiFetch } from '@/lib/api-fetch';
import { formatDate } from '@/lib/format';
import { useAction, useApi } from '@/lib/use-api';

interface Dated {
  id: string;
  effectiveFrom: string;
  effectiveTo: string | null;
}
interface Registration extends Dated {
  registered: boolean;
  gstHstNumber: string | null;
  filingFrequency: string | null;
}
interface MethodRow extends Dated {
  method: 'regular' | 'quick';
}
interface PayrollRow extends Dated {
  payrollAccountStatus: 'not_registered' | 'registered' | 'not_applicable';
  remitterType: string | null;
}
interface TaxData {
  gstRegistrations: Registration[];
  gstMethods: MethodRow[];
  payrollSettings: PayrollRow[];
}

const FREQ = { monthly: 'Monthly', quarterly: 'Quarterly', annual: 'Annual' } as const;
const PAYROLL = {
  not_registered: 'No payroll account',
  registered: 'Payroll account registered',
  not_applicable: 'Not applicable (no employees)',
} as const;
const REMITTER = {
  regular: 'Regular',
  quarterly: 'Quarterly',
  accelerated_1: 'Accelerated (threshold 1)',
  accelerated_2: 'Accelerated (threshold 2)',
} as const;
const range = (r: Dated) =>
  `${formatDate(r.effectiveFrom)} → ${r.effectiveTo ? formatDate(r.effectiveTo) : 'now'}`;

/**
 * GST/HST registration, accounting method and payroll account status as DATED history: a change adds a record starting on a date
 * and closes the previous one the day before. The method can only start on the first day of a reporting period. These are
 * recordkeeping settings; you remain responsible for your filings and your accountant decides what is right for you.
 */
export function TaxSettings({
  corporationPath,
  canEdit,
  today,
  onChanged,
}: {
  corporationPath: (suffix: string) => string;
  canEdit: boolean;
  today: string;
  onChanged?: () => void;
}) {
  const api = useApi<TaxData>(corporationPath('/tax-settings'));
  const d = api.data;
  const reg = d?.gstRegistrations.find((r) => r.effectiveTo === null);
  const method = d?.gstMethods.find((m) => m.effectiveTo === null);
  const pay = d?.payrollSettings.find((p) => p.effectiveTo === null);
  const done = () => {
    api.reload();
    onChanged?.();
  };
  return (
    <LoadState loading={api.loading} error={api.error} hasData={!!d} onRetry={api.reload} rows={3}>
      {d ? (
        <div className="flex flex-col gap-6">
          <Card>
            <CardHeader>
              <CardTitle>GST/HST registration</CardTitle>
              <CardDescription>
                {reg
                  ? reg.registered
                    ? `Registered: ${reg.gstHstNumber}, filing ${FREQ[reg.filingFrequency as keyof typeof FREQ]?.toLowerCase()}, since ${formatDate(reg.effectiveFrom)}.`
                    : `Not registered since ${formatDate(reg.effectiveFrom)}.`
                  : 'No registration recorded yet.'}
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              {canEdit ? (
                <RegistrationForm
                  corporationPath={corporationPath}
                  current={reg}
                  today={today}
                  onSaved={done}
                />
              ) : null}
              <History
                label="Registration history"
                rows={d.gstRegistrations.map((r) => [
                  range(r),
                  r.registered
                    ? `Registered · ${r.gstHstNumber} · ${FREQ[r.filingFrequency as keyof typeof FREQ]}`
                    : 'Not registered',
                ])}
              />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>GST/HST accounting method</CardTitle>
              <CardDescription>
                {method
                  ? `${method.method === 'quick' ? 'Quick Method' : 'Regular method'} since ${formatDate(method.effectiveFrom)}.`
                  : reg?.registered
                    ? 'No method recorded yet.'
                    : 'Record a GST/HST registration first: the method applies to a registered period.'}
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              {canEdit && reg?.registered ? (
                <MethodForm
                  corporationPath={corporationPath}
                  current={method}
                  today={today}
                  onSaved={done}
                />
              ) : null}
              <History
                label="Method history"
                rows={d.gstMethods.map((m) => [
                  range(m),
                  m.method === 'quick' ? 'Quick Method' : 'Regular method',
                ])}
              />
              <p className="t-meta">
                The method can only change on the first day of a reporting period. Whether the Quick
                Method suits you is a question for your accountant.
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Payroll account</CardTitle>
              <CardDescription>
                {pay
                  ? `${PAYROLL[pay.payrollAccountStatus]}${pay.remitterType ? `, ${REMITTER[pay.remitterType as keyof typeof REMITTER]?.toLowerCase()} remitter` : ''}, since ${formatDate(pay.effectiveFrom)}.`
                  : 'No payroll status recorded yet.'}
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              {canEdit ? (
                <PayrollForm
                  corporationPath={corporationPath}
                  current={pay}
                  today={today}
                  onSaved={done}
                />
              ) : null}
              <History
                label="Payroll history"
                rows={d.payrollSettings.map((p) => [
                  range(p),
                  `${PAYROLL[p.payrollAccountStatus]}${p.remitterType ? ` · ${REMITTER[p.remitterType as keyof typeof REMITTER]}` : ''}`,
                ])}
              />
            </CardContent>
          </Card>
        </div>
      ) : null}
    </LoadState>
  );
}

function History({ label, rows }: { label: string; rows: [string, string][] }) {
  if (rows.length === 0) return null;
  return (
    <Table label={label}>
      <TableHeader>
        <TableRow>
          <TableHead>Period</TableHead>
          <TableHead>Setting</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map(([a, b], i) => (
          <TableRow key={i}>
            <TableCell className="whitespace-nowrap text-sm">
              {a}
              {i === 0 ? (
                <>
                  {' '}
                  <StatusBadge tone="info">Current</StatusBadge>
                </>
              ) : null}
            </TableCell>
            <TableCell className="text-sm">{b}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function RegistrationForm({
  corporationPath,
  current,
  today,
  onSaved,
}: {
  corporationPath: (s: string) => string;
  current: Registration | undefined;
  today: string;
  onSaved: () => void;
}) {
  const action = useAction();
  const [registered, setRegistered] = React.useState(current?.registered ?? true);
  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = formValues(e.currentTarget);
    const ok = await action.run(() =>
      apiFetch(
        'POST',
        corporationPath('/gst-registrations'),
        registered
          ? {
              registered: true,
              gstHstNumber: v.gstHstNumber,
              filingFrequency: v.filingFrequency,
              effectiveFrom: v.effectiveFrom,
            }
          : { registered: false, effectiveFrom: v.effectiveFrom },
      ),
    );
    if (ok) onSaved();
  }
  return (
    <form
      onSubmit={onSubmit}
      className="flex flex-col gap-4 rounded-md border border-border p-4"
      noValidate
    >
      <h3 className="text-sm font-semibold">
        {current ? 'Record a change' : 'Record your registration'}
      </h3>
      <CheckField
        name="registered"
        label="Registered for GST/HST"
        checked={registered}
        onChange={(e) => setRegistered(e.target.checked)}
      />
      <div className="grid gap-4 sm:grid-cols-3">
        {registered ? (
          <>
            <TextField
              name="gstHstNumber"
              label="GST/HST number *"
              placeholder="123456789RT0001"
              defaultValue={current?.gstHstNumber ?? ''}
              error={action.fields.gstHstNumber}
            />
            <SelectField
              name="filingFrequency"
              label="Filing frequency *"
              defaultValue={current?.filingFrequency ?? 'quarterly'}
              options={Object.entries(FREQ).map(([value, label]) => ({ value, label }))}
              error={action.fields.filingFrequency}
            />
          </>
        ) : null}
        <TextField
          name="effectiveFrom"
          label="Effective from *"
          type="date"
          defaultValue={today}
          error={action.fields.effectiveFrom}
        />
      </div>
      <FormError message={action.error} />
      <FormActions busy={action.busy} submitLabel="Save registration" />
    </form>
  );
}

function MethodForm({
  corporationPath,
  current,
  today,
  onSaved,
}: {
  corporationPath: (s: string) => string;
  current: MethodRow | undefined;
  today: string;
  onSaved: () => void;
}) {
  const action = useAction();
  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = formValues(e.currentTarget);
    if (
      await action.run(() =>
        apiFetch('POST', corporationPath('/gst-methods'), {
          method: v.method,
          effectiveFrom: v.effectiveFrom,
        }),
      )
    )
      onSaved();
  }
  return (
    <form
      onSubmit={onSubmit}
      className="flex flex-col gap-4 rounded-md border border-border p-4"
      noValidate
    >
      <h3 className="text-sm font-semibold">
        {current ? 'Change the method' : 'Record the method'}
      </h3>
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          name="method"
          label="Method *"
          defaultValue={current?.method ?? 'regular'}
          options={[
            { value: 'regular', label: 'Regular method' },
            { value: 'quick', label: 'Quick Method' },
          ]}
          error={action.fields.method}
        />
        <TextField
          name="effectiveFrom"
          label="Effective from *"
          type="date"
          defaultValue={today}
          hint="The first day of a reporting period."
          error={action.fields.effectiveFrom}
        />
      </div>
      <FormError message={action.error} />
      <FormActions busy={action.busy} submitLabel="Save method" />
    </form>
  );
}

function PayrollForm({
  corporationPath,
  current,
  today,
  onSaved,
}: {
  corporationPath: (s: string) => string;
  current: PayrollRow | undefined;
  today: string;
  onSaved: () => void;
}) {
  const action = useAction();
  const [status, setStatus] = React.useState<PayrollRow['payrollAccountStatus']>(
    current?.payrollAccountStatus ?? 'not_registered',
  );
  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = formValues(e.currentTarget);
    if (
      await action.run(() =>
        apiFetch('POST', corporationPath('/payroll-settings'), {
          payrollAccountStatus: status,
          remitterType: status === 'registered' && v.remitterType ? v.remitterType : null,
          effectiveFrom: v.effectiveFrom,
        }),
      )
    )
      onSaved();
  }
  return (
    <form
      onSubmit={onSubmit}
      className="flex flex-col gap-4 rounded-md border border-border p-4"
      noValidate
    >
      <h3 className="text-sm font-semibold">
        {current ? 'Record a change' : 'Record your payroll status'}
      </h3>
      <div className="grid gap-4 sm:grid-cols-3">
        <SelectField
          name="payrollAccountStatus"
          label="Status *"
          value={status}
          onChange={(e) => setStatus(e.target.value as typeof status)}
          options={Object.entries(PAYROLL).map(([value, label]) => ({ value, label }))}
          error={action.fields.payrollAccountStatus}
        />
        {status === 'registered' ? (
          <SelectField
            name="remitterType"
            label="Remitter type"
            defaultValue={current?.remitterType ?? ''}
            placeholder="Not set"
            options={Object.entries(REMITTER).map(([value, label]) => ({ value, label }))}
            error={action.fields.remitterType}
          />
        ) : null}
        <TextField
          name="effectiveFrom"
          label="Effective from *"
          type="date"
          defaultValue={today}
          error={action.fields.effectiveFrom}
        />
      </div>
      <FormError message={action.error} />
      <FormActions busy={action.busy} submitLabel="Save payroll status" />
    </form>
  );
}

export function TaxNotice() {
  return (
    <Alert tone="info">
      These settings record what you tell us. NorthLedger does not file for you or decide what
      applies to you: you are responsible for your filings, and your accountant can confirm each
      setting.
    </Alert>
  );
}
