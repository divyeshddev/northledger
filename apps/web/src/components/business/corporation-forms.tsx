'use client';

import * as React from 'react';
import {
  CheckField,
  FormActions,
  FormError,
  SelectField,
  TextField,
  blankToNull,
  formValues,
} from '@/components/data/forms';
import { Alert } from '@/components/ui/alert';
import { apiFetch } from '@/lib/api-fetch';
import { MONTHS, PROVINCES } from '@/lib/constants';
import { useAction } from '@/lib/use-api';

export interface CorporationRecord {
  id: string;
  legalName: string;
  operatingName: string | null;
  businessNumber: string | null;
  province: string;
  incorporationDate: string | null;
  fiscalYearEndMonth: number;
  fiscalYearEndDay: number;
  timezone: string;
  functionalCurrency: string;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  postalCode: string | null;
  industry: string | null;
  website: string | null;
  reportingPreference: 'accrual' | 'cash';
  invoicesOtherCurrencies: boolean;
  onboardingSteps: Record<string, string>;
  role: string;
}

const TIMEZONES = [
  'America/St_Johns',
  'America/Halifax',
  'America/Toronto',
  'America/Winnipeg',
  'America/Regina',
  'America/Edmonton',
  'America/Vancouver',
  'America/Whitehorse',
];

/** Address, industry, website, reporting preference and the currency flag. Operational settings (Owner and Admin). */
export function BusinessProfileForm({
  corporation,
  corporationPath,
  canEdit,
  onSaved,
  submitLabel = 'Save business profile',
}: {
  corporation: CorporationRecord;
  corporationPath: (suffix: string) => string;
  canEdit: boolean;
  onSaved: () => void;
  submitLabel?: string;
}) {
  const action = useAction();
  const f = action.fields;
  const [saved, setSaved] = React.useState(false);
  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = formValues(e.currentTarget);
    const body = {
      operatingName: blankToNull(v.operatingName),
      addressLine1: blankToNull(v.addressLine1),
      addressLine2: blankToNull(v.addressLine2),
      city: blankToNull(v.city),
      postalCode: blankToNull(v.postalCode),
      industry: blankToNull(v.industry),
      website: blankToNull(v.website),
      reportingPreference: v.reportingPreference,
      invoicesOtherCurrencies:
        new FormData(e.currentTarget).get('invoicesOtherCurrencies') === 'on',
    };
    setSaved(false);
    if (await action.run(() => apiFetch('PATCH', corporationPath(''), body))) {
      setSaved(true);
      onSaved();
    }
  }
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      <fieldset disabled={!canEdit || action.busy} className="flex flex-col gap-4">
        <TextField
          name="operatingName"
          label="Operating name"
          hint="If you trade under a different name."
          defaultValue={corporation.operatingName ?? ''}
          maxLength={200}
          error={f.operatingName}
        />
        <TextField
          name="addressLine1"
          label="Address"
          defaultValue={corporation.addressLine1 ?? ''}
          error={f.addressLine1}
          autoComplete="address-line1"
        />
        <TextField
          name="addressLine2"
          label="Address line 2"
          defaultValue={corporation.addressLine2 ?? ''}
          error={f.addressLine2}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            name="city"
            label="City"
            defaultValue={corporation.city ?? ''}
            error={f.city}
          />
          <TextField
            name="postalCode"
            label="Postal code"
            defaultValue={corporation.postalCode ?? ''}
            error={f.postalCode}
          />
          <TextField
            name="industry"
            label="Industry"
            defaultValue={corporation.industry ?? ''}
            error={f.industry}
          />
          <TextField
            name="website"
            label="Website"
            placeholder="https://"
            defaultValue={corporation.website ?? ''}
            error={f.website}
          />
        </div>
        <SelectField
          name="reportingPreference"
          label="Reporting preference"
          hint="How you would like reports presented. It is a preference only: your books are kept the same way either way, and your accountant decides how you file."
          defaultValue={corporation.reportingPreference}
          options={[
            { value: 'accrual', label: 'Accrual (income and expenses when they occur)' },
            { value: 'cash', label: 'Cash (when money moves)' },
          ]}
          error={f.reportingPreference}
        />
        <CheckField
          name="invoicesOtherCurrencies"
          label="I invoice some clients in other currencies"
          hint={`Your books are kept in ${corporation.functionalCurrency}. Foreign-currency invoicing screens come later.`}
          defaultChecked={corporation.invoicesOtherCurrencies}
        />
      </fieldset>
      <FormError message={action.error} />
      {saved ? (
        <Alert tone="info" role="status">
          Saved.
        </Alert>
      ) : null}
      {canEdit ? (
        <FormActions busy={action.busy} submitLabel={submitLabel} />
      ) : (
        <p className="t-meta">Only an Owner or Admin can change these settings.</p>
      )}
    </form>
  );
}

/** Legal name, business number, province, fiscal year end and timezone. Legal settings (Owner and Admin). */
export function LegalForm({
  corporation,
  corporationPath,
  canEdit,
  onSaved,
}: {
  corporation: CorporationRecord;
  corporationPath: (suffix: string) => string;
  canEdit: boolean;
  onSaved: () => void;
}) {
  const action = useAction();
  const f = action.fields;
  const [saved, setSaved] = React.useState(false);
  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = formValues(e.currentTarget);
    const body = {
      legalName: v.legalName,
      businessNumber: blankToNull(v.businessNumber?.toUpperCase()),
      province: v.province,
      incorporationDate: blankToNull(v.incorporationDate),
      fiscalYearEndMonth: Number(v.fiscalYearEndMonth),
      fiscalYearEndDay: Number(v.fiscalYearEndDay),
      timezone: v.timezone,
    };
    setSaved(false);
    if (await action.run(() => apiFetch('PATCH', corporationPath(''), body))) {
      setSaved(true);
      onSaved();
    }
  }
  const zones = TIMEZONES.includes(corporation.timezone)
    ? TIMEZONES
    : [corporation.timezone, ...TIMEZONES];
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      <fieldset disabled={!canEdit || action.busy} className="flex flex-col gap-4">
        <TextField
          name="legalName"
          label="Legal name *"
          defaultValue={corporation.legalName}
          required
          maxLength={200}
          error={f.legalName}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            name="businessNumber"
            label="Business number"
            hint="9 digits, optionally followed by a program account such as RT0001. Treated as confidential."
            defaultValue={corporation.businessNumber ?? ''}
            maxLength={15}
            error={f.businessNumber}
          />
          <TextField
            name="incorporationDate"
            label="Incorporation date"
            type="date"
            defaultValue={corporation.incorporationDate ?? ''}
            error={f.incorporationDate}
          />
          <SelectField
            name="province"
            label="Province of incorporation"
            defaultValue={corporation.province}
            options={PROVINCES}
            error={f.province}
          />
          <SelectField
            name="timezone"
            label="Timezone"
            hint="Decides which day a date belongs to."
            defaultValue={corporation.timezone}
            options={zones.map((z) => ({
              value: z,
              label: z.replace('America/', '').replace('_', ' '),
            }))}
            error={f.timezone}
          />
          <SelectField
            name="fiscalYearEndMonth"
            label="Fiscal year ends: month"
            defaultValue={String(corporation.fiscalYearEndMonth)}
            options={MONTHS.map((m, i) => ({ value: String(i + 1), label: m }))}
            error={f.fiscalYearEndMonth}
          />
          <TextField
            name="fiscalYearEndDay"
            label="Day"
            type="number"
            min={1}
            max={31}
            defaultValue={corporation.fiscalYearEndDay}
            error={f.fiscalYearEndDay}
          />
        </div>
      </fieldset>
      <p className="t-meta">
        The fiscal year end sets the default for the fiscal years generated from now on and for
        quarterly and annual GST/HST periods. Years that already exist in your books are not changed
        by it.
      </p>
      <FormError message={action.error} />
      {saved ? (
        <Alert tone="info" role="status">
          Saved.
        </Alert>
      ) : null}
      {canEdit ? (
        <FormActions busy={action.busy} submitLabel="Save legal details" />
      ) : (
        <p className="t-meta">Only an Owner or Admin can change these settings.</p>
      )}
    </form>
  );
}
