'use client';

import * as React from 'react';
import {
  AreaField,
  CheckField,
  FormActions,
  FormError,
  SelectField,
  TextField,
  blankToNull,
  formValues,
} from '@/components/data/forms';
import { apiFetch } from '@/lib/api-fetch';
import { CURRENCIES, PROVINCES } from '@/lib/constants';
import { useAction } from '@/lib/use-api';

export interface ClientRecord {
  id: string;
  name: string;
  companyName: string | null;
  email: string | null;
  phone: string | null;
  website: string | null;
  billingAddressLine1: string | null;
  billingAddressLine2: string | null;
  billingCity: string | null;
  billingRegion: string | null;
  billingPostalCode: string | null;
  billingCountry: string;
  taxIdentifier: string | null;
  paymentTermsDays: number;
  currency: string;
  provinceForTax: string | null;
  isNonResident: boolean;
  notes: string | null;
  status: 'active' | 'archived';
}

/** Create (with an optional first contact) or edit a client. Server validation messages appear on the field they belong to. */
export function ClientForm({
  corporationPath,
  initial,
  onSaved,
  onCancel,
}: {
  corporationPath: (suffix: string) => string;
  initial?: ClientRecord;
  onSaved: (client: ClientRecord) => void;
  /** Omit when the form is not in a dialog (nothing to cancel back to). */
  onCancel?: () => void;
}) {
  const action = useAction();
  const f = action.fields;

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = formValues(e.currentTarget);
    const checked = new FormData(e.currentTarget).get('isNonResident') === 'on';
    const body: Record<string, unknown> = {
      name: v.name,
      companyName: v.companyName ?? '',
      email: v.email ?? '',
      phone: v.phone ?? '',
      website: v.website ?? '',
      billingAddressLine1: v.billingAddressLine1 ?? '',
      billingAddressLine2: v.billingAddressLine2 ?? '',
      billingCity: v.billingCity ?? '',
      billingRegion: v.billingRegion ?? '',
      billingPostalCode: v.billingPostalCode ?? '',
      billingCountry: (v.billingCountry || 'CA').toUpperCase(),
      taxIdentifier: v.taxIdentifier ?? '',
      paymentTermsDays: Number(v.paymentTermsDays || 30),
      currency: v.currency,
      provinceForTax: blankToNull(v.provinceForTax),
      isNonResident: checked,
      notes: v.notes ?? '',
    };
    const saved = await action.run(async () => {
      if (initial)
        return apiFetch<ClientRecord>('PATCH', corporationPath(`/clients/${initial.id}`), body);
      if (v.contactName) {
        body.contact = {
          name: v.contactName,
          email: v.contactEmail ?? '',
          phone: v.contactPhone ?? '',
          position: v.contactPosition ?? '',
        };
      }
      return apiFetch<ClientRecord>('POST', corporationPath('/clients'), body);
    });
    if (saved) onSaved(saved);
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      <TextField
        name="name"
        label="Client name *"
        defaultValue={initial?.name}
        required
        maxLength={200}
        error={f.name}
        autoFocus
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          name="companyName"
          label="Company name"
          defaultValue={initial?.companyName ?? ''}
          maxLength={200}
          error={f.companyName}
        />
        <TextField
          name="email"
          label="Email"
          type="email"
          defaultValue={initial?.email ?? ''}
          error={f.email}
          autoComplete="off"
        />
        <TextField
          name="phone"
          label="Phone"
          defaultValue={initial?.phone ?? ''}
          error={f.phone}
          autoComplete="off"
        />
        <TextField
          name="website"
          label="Website"
          defaultValue={initial?.website ?? ''}
          placeholder="https://"
          error={f.website}
        />
      </div>
      <fieldset className="flex flex-col gap-4">
        <legend className="t-table-head pb-1">Billing address</legend>
        <TextField
          name="billingAddressLine1"
          label="Address"
          defaultValue={initial?.billingAddressLine1 ?? ''}
          error={f.billingAddressLine1}
        />
        <TextField
          name="billingAddressLine2"
          label="Address line 2"
          defaultValue={initial?.billingAddressLine2 ?? ''}
          error={f.billingAddressLine2}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            name="billingCity"
            label="City"
            defaultValue={initial?.billingCity ?? ''}
            error={f.billingCity}
          />
          <TextField
            name="billingRegion"
            label="Province or state"
            defaultValue={initial?.billingRegion ?? ''}
            error={f.billingRegion}
          />
          <TextField
            name="billingPostalCode"
            label="Postal code"
            defaultValue={initial?.billingPostalCode ?? ''}
            error={f.billingPostalCode}
          />
          <TextField
            name="billingCountry"
            label="Country (2 letters)"
            defaultValue={initial?.billingCountry ?? 'CA'}
            maxLength={2}
            error={f.billingCountry}
          />
        </div>
      </fieldset>
      <fieldset className="flex flex-col gap-4">
        <legend className="t-table-head pb-1">Billing terms</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            name="paymentTermsDays"
            label="Payment terms (days)"
            type="number"
            min={0}
            max={365}
            defaultValue={initial?.paymentTermsDays ?? 30}
            error={f.paymentTermsDays}
          />
          <SelectField
            name="currency"
            label="Currency"
            defaultValue={initial?.currency ?? 'CAD'}
            options={CURRENCIES}
            error={f.currency}
          />
          <SelectField
            name="provinceForTax"
            label="Province for tax"
            hint="Used for place of supply when invoicing."
            defaultValue={initial?.provinceForTax ?? ''}
            placeholder="Not set"
            options={PROVINCES}
            error={f.provinceForTax}
          />
          <TextField
            name="taxIdentifier"
            label="Tax identifier"
            hint="Optional: their GST/HST or business number."
            defaultValue={initial?.taxIdentifier ?? ''}
            error={f.taxIdentifier}
          />
        </div>
        <CheckField
          name="isNonResident"
          label="This client is not resident in Canada"
          defaultChecked={initial?.isNonResident}
        />
      </fieldset>
      {!initial ? (
        <fieldset className="flex flex-col gap-4">
          <legend className="t-table-head pb-1">Main contact (optional)</legend>
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField name="contactName" label="Contact name" error={f['contact.name']} />
            <TextField name="contactPosition" label="Position" error={f['contact.position']} />
            <TextField
              name="contactEmail"
              label="Contact email"
              type="email"
              error={f['contact.email']}
            />
            <TextField name="contactPhone" label="Contact phone" error={f['contact.phone']} />
          </div>
        </fieldset>
      ) : null}
      <AreaField
        name="notes"
        label="Notes"
        defaultValue={initial?.notes ?? ''}
        maxLength={4000}
        error={f.notes}
      />
      <FormError message={action.error} />
      <FormActions
        busy={action.busy}
        submitLabel={initial ? 'Save changes' : 'Create client'}
        onCancel={onCancel}
      />
    </form>
  );
}
