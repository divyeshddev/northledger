'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input, inputClasses } from '@/components/ui/input';
import { apiFetch, ApiRequestError } from '@/lib/api-fetch';
import { cn } from '@/lib/utils';

const provinces = ['AB', 'BC', 'MB', 'NB', 'NL', 'NS', 'NT', 'NU', 'ON', 'PE', 'QC', 'SK', 'YT'];
const months = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export function OnboardingForm({ existingWorkspaceId }: { existingWorkspaceId: string | null }) {
  const router = useRouter();
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const val = (k: string) => String(f.get(k) ?? '').trim();
    setBusy(true);
    setError(null);
    try {
      let workspaceId = existingWorkspaceId;
      if (!workspaceId) {
        const ws = await apiFetch<{ id: string }>('POST', '/workspaces', {
          name: val('workspaceName'),
        });
        workspaceId = ws.id;
      }
      await apiFetch('POST', `/workspaces/${workspaceId}/corporations`, {
        legalName: val('legalName'),
        ...(val('operatingName') ? { operatingName: val('operatingName') } : {}),
        ...(val('businessNumber') ? { businessNumber: val('businessNumber').toUpperCase() } : {}),
        province: val('province'),
        fiscalYearEndMonth: Number(val('fyMonth')),
        fiscalYearEndDay: Number(val('fyDay')),
      });
      router.replace('/dashboard');
      router.refresh();
    } catch (err) {
      setBusy(false);
      setError(
        err instanceof ApiRequestError ? err.message : 'Something went wrong. Please try again.',
      );
    }
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-5">
      {!existingWorkspaceId ? (
        <Field
          id="workspaceName"
          label="Workspace name"
          hint="For example your name or your accounting practice."
        >
          {(c) => <Input {...c} name="workspaceName" required maxLength={100} />}
        </Field>
      ) : null}
      <Field id="legalName" label="Corporation legal name">
        {(c) => (
          <Input {...c} name="legalName" required maxLength={200} autoComplete="organization" />
        )}
      </Field>
      <Field id="operatingName" label="Operating name (optional)">
        {(c) => <Input {...c} name="operatingName" maxLength={200} />}
      </Field>
      <Field
        id="businessNumber"
        label="Business number (optional)"
        hint="9 digits, optionally followed by a program account such as RT0001. Treated as confidential."
      >
        {(c) => (
          <Input
            {...c}
            name="businessNumber"
            inputMode="text"
            maxLength={15}
            pattern="[0-9]{9}([A-Za-z]{2}[0-9]{4})?"
          />
        )}
      </Field>
      <Field id="province" label="Province or territory">
        {(c) => (
          <select {...c} name="province" defaultValue="ON" className={cn(inputClasses)}>
            {provinces.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        )}
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field id="fyMonth" label="Fiscal year ends: month">
          {(c) => (
            <select {...c} name="fyMonth" defaultValue="12" className={cn(inputClasses)}>
              {months.map((m, i) => (
                <option key={m} value={i + 1}>
                  {m}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field id="fyDay" label="Day">
          {(c) => (
            <Input {...c} name="fyDay" type="number" min={1} max={31} defaultValue={31} required />
          )}
        </Field>
      </div>
      {error ? (
        <Alert tone="negative" role="alert">
          {error}
        </Alert>
      ) : null}
      <Button type="submit" size="lg" disabled={busy}>
        {busy ? 'Saving…' : 'Continue'}
      </Button>
    </form>
  );
}
