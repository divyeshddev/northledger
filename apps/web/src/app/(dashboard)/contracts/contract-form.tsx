'use client';

import * as React from 'react';
import {
  BILLING_FREQUENCIES,
  BILLING_MODELS,
  BILLING_MODEL_LABEL,
  CONTRACT_TYPES,
  CONTRACT_TYPE_LABEL,
  RECURRING_CADENCES,
  allowedBillingModels,
  defaultBillingModel,
  requiredRateField,
  type BillingModel,
  type ContractStatus,
  type ContractType,
  type RecurringCadence,
} from '@northledger/domain/business';
import {
  AreaField,
  FormActions,
  FormError,
  SelectField,
  TextField,
  formValues,
} from '@/components/data/forms';
import { apiFetch } from '@/lib/api-fetch';
import { CURRENCIES } from '@/lib/constants';
import { useAction, useApi } from '@/lib/use-api';

export interface ContractRecord {
  id: string;
  clientId: string;
  contractNumber: string;
  title: string;
  description: string | null;
  contractType: ContractType;
  billingModel: BillingModel;
  hourlyRate: string | null;
  dailyRate: string | null;
  fixedAmount: string | null;
  monthlyRetainer: string | null;
  expectedHours: string | null;
  startDate: string | null;
  endDate: string | null;
  currency: string;
  billingFrequency: string | null;
  paymentTermsDays: number | null;
  recurringCadence: RecurringCadence | null;
  recurringIntervalDays: number | null;
  recurringNextDate: string | null;
  renewalReminderDays: number | null;
  status: ContractStatus;
}

const FREQUENCY_LABEL: Record<(typeof BILLING_FREQUENCIES)[number], string> = {
  weekly: 'Weekly',
  biweekly: 'Every two weeks',
  monthly: 'Monthly',
  quarterly: 'Quarterly',
  on_completion: 'On completion',
  custom: 'Custom',
};
const CADENCE_LABEL: Record<RecurringCadence, string> = {
  weekly: 'Weekly',
  biweekly: 'Every two weeks',
  monthly: 'Monthly',
  quarterly: 'Quarterly',
  custom: 'Custom (every N days)',
};
const RATE_LABEL = {
  hourly_rate: ['hourlyRate', 'Hourly rate *'],
  daily_rate: ['dailyRate', 'Daily rate *'],
  fixed_amount: ['fixedAmount', 'Fixed amount *'],
  monthly_retainer: ['monthlyRetainer', 'Monthly retainer *'],
} as const;

/** Create or edit a contract. The billing model decides which rate is asked for; the server applies the same shared rules. */
export function ContractForm({
  corporationPath,
  initial,
  defaultClientId,
  onSaved,
  onCancel,
}: {
  corporationPath: (suffix: string) => string;
  initial?: ContractRecord;
  defaultClientId?: string;
  onSaved: (contract: ContractRecord) => void;
  /** Omit when the form is not in a dialog (nothing to cancel back to). */
  onCancel?: () => void;
}) {
  const action = useAction();
  const f = action.fields;
  const clients = useApi<{ items: { id: string; name: string }[] }>(
    corporationPath('/clients?limit=100&status=active'),
  );
  const next = useApi<{ contractNumber: string }>(
    initial ? null : corporationPath('/contracts/next-number'),
  );
  const [type, setType] = React.useState<ContractType>(initial?.contractType ?? 'hourly');
  const [model, setModel] = React.useState<BillingModel>(initial?.billingModel ?? 'time_hours');
  const [cadence, setCadence] = React.useState<RecurringCadence | ''>(
    initial?.recurringCadence ?? '',
  );
  const models = allowedBillingModels(type);
  const rate = requiredRateField(model);

  function changeType(t: ContractType) {
    setType(t);
    if (!allowedBillingModels(t).includes(model)) setModel(defaultBillingModel(t));
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = formValues(e.currentTarget);
    const num = (x: string | undefined) => (x ? Number(x) : null);
    const str = (x: string | undefined) => (x ? x : null);
    const body: Record<string, unknown> = {
      clientId: v.clientId,
      contractNumber: v.contractNumber,
      title: v.title,
      description: v.description ?? '',
      contractType: type,
      billingModel: model,
      hourlyRate: model === 'time_hours' ? str(v.hourlyRate) : null,
      dailyRate: model === 'time_days' ? str(v.dailyRate) : null,
      fixedAmount: model === 'fixed' || model === 'milestone' ? str(v.fixedAmount) : null,
      monthlyRetainer: model === 'recurring' ? str(v.monthlyRetainer) : null,
      expectedHours: str(v.expectedHours),
      startDate: v.startDate ?? '',
      endDate: v.endDate ?? '',
      currency: v.currency,
      billingFrequency: str(v.billingFrequency),
      paymentTermsDays: num(v.paymentTermsDays),
      recurringCadence: cadence === '' ? null : cadence,
      recurringIntervalDays: cadence === 'custom' ? num(v.recurringIntervalDays) : null,
      recurringNextDate: cadence === '' ? '' : (v.recurringNextDate ?? ''),
      renewalReminderDays: num(v.renewalReminderDays),
    };
    if (!initial) body.status = v.status || 'draft';
    const saved = await action.run(() =>
      initial
        ? apiFetch<ContractRecord>('PATCH', corporationPath(`/contracts/${initial.id}`), body)
        : apiFetch<ContractRecord>('POST', corporationPath('/contracts'), body),
    );
    if (saved) onSaved(saved);
  }

  const clientOptions = (clients.data?.items ?? []).map((c) => ({ value: c.id, label: c.name }));
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          name="clientId"
          label="Client *"
          defaultValue={initial?.clientId ?? defaultClientId ?? ''}
          placeholder="Choose a client"
          options={clientOptions}
          error={f.clientId}
          required
        />
        <TextField
          name="contractNumber"
          label="Contract number *"
          key={initial?.id ?? next.data?.contractNumber ?? 'n'}
          defaultValue={initial?.contractNumber ?? next.data?.contractNumber ?? ''}
          required
          maxLength={40}
          error={f.contractNumber}
        />
      </div>
      <TextField
        name="title"
        label="Title *"
        defaultValue={initial?.title}
        required
        maxLength={200}
        error={f.title}
        autoFocus
      />
      <AreaField
        name="description"
        label="Description"
        defaultValue={initial?.description ?? ''}
        maxLength={4000}
        error={f.description}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          name="contractType"
          label="Contract type *"
          value={type}
          onChange={(e) => changeType(e.target.value as ContractType)}
          options={CONTRACT_TYPES.map((t) => ({ value: t, label: CONTRACT_TYPE_LABEL[t] }))}
          error={f.contractType}
        />
        <SelectField
          name="billingModel"
          label="How it is billed *"
          value={model}
          onChange={(e) => setModel(e.target.value as BillingModel)}
          options={(type === 'custom' ? BILLING_MODELS : models).map((m) => ({
            value: m,
            label: BILLING_MODEL_LABEL[m],
          }))}
          error={f.billingModel}
        />
        {rate ? (
          <TextField
            name={RATE_LABEL[rate][0]}
            label={RATE_LABEL[rate][1]}
            key={rate}
            defaultValue={initial?.[RATE_LABEL[rate][0]] ?? ''}
            inputMode="decimal"
            placeholder="0.00"
            hint="Dollars, at most two decimals."
            error={f[RATE_LABEL[rate][0]]}
          />
        ) : null}
        {model === 'milestone' ? (
          <TextField
            name="fixedAmount"
            label="Total value (optional)"
            defaultValue={initial?.fixedAmount ?? ''}
            inputMode="decimal"
            placeholder="0.00"
            error={f.fixedAmount}
          />
        ) : null}
        <TextField
          name="expectedHours"
          label="Expected hours"
          defaultValue={initial?.expectedHours ?? ''}
          inputMode="decimal"
          error={f.expectedHours}
        />
        <SelectField
          name="currency"
          label="Currency"
          defaultValue={initial?.currency ?? 'CAD'}
          options={CURRENCIES}
          error={f.currency}
        />
        <TextField
          name="startDate"
          label="Start date"
          type="date"
          defaultValue={initial?.startDate ?? ''}
          error={f.startDate}
        />
        <TextField
          name="endDate"
          label="End date"
          type="date"
          defaultValue={initial?.endDate ?? ''}
          error={f.endDate}
        />
        <SelectField
          name="billingFrequency"
          label="Billing frequency"
          defaultValue={initial?.billingFrequency ?? ''}
          placeholder="Not set"
          options={BILLING_FREQUENCIES.map((x) => ({ value: x, label: FREQUENCY_LABEL[x] }))}
          error={f.billingFrequency}
        />
        <TextField
          name="paymentTermsDays"
          label="Payment terms (days)"
          type="number"
          min={0}
          max={365}
          defaultValue={initial?.paymentTermsDays ?? ''}
          hint="Leave empty to use the client's terms."
          error={f.paymentTermsDays}
        />
        <TextField
          name="renewalReminderDays"
          label="Renewal reminder (days before end)"
          type="number"
          min={0}
          max={365}
          defaultValue={initial?.renewalReminderDays ?? ''}
          hint="Needs an end date. Reminders themselves arrive with tasks."
          error={f.renewalReminderDays}
        />
        {!initial ? (
          <SelectField
            name="status"
            label="Status"
            defaultValue="draft"
            options={[
              { value: 'draft', label: 'Draft' },
              { value: 'active', label: 'Active' },
            ]}
            error={f.status}
          />
        ) : null}
      </div>
      <fieldset className="flex flex-col gap-4">
        <legend className="t-table-head pb-1">Recurring schedule (optional)</legend>
        <p className="t-meta">
          Recurring contracts get draft invoices on this schedule once invoicing exists. Nothing is
          ever sent automatically.
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField
            name="recurringCadence"
            label="Repeats"
            value={cadence}
            onChange={(e) => setCadence(e.target.value as RecurringCadence | '')}
            placeholder="Does not repeat"
            options={RECURRING_CADENCES.map((x) => ({ value: x, label: CADENCE_LABEL[x] }))}
            error={f.recurringCadence}
          />
          {cadence === 'custom' ? (
            <TextField
              name="recurringIntervalDays"
              label="Every N days *"
              type="number"
              min={1}
              max={366}
              defaultValue={initial?.recurringIntervalDays ?? ''}
              error={f.recurringIntervalDays}
            />
          ) : null}
          {cadence !== '' ? (
            <TextField
              name="recurringNextDate"
              label="Next date"
              type="date"
              defaultValue={initial?.recurringNextDate ?? ''}
              error={f.recurringNextDate}
            />
          ) : null}
        </div>
      </fieldset>
      <FormError message={action.error} />
      <FormActions
        busy={action.busy}
        submitLabel={initial ? 'Save changes' : 'Create contract'}
        onCancel={onCancel}
      />
    </form>
  );
}
