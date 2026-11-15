'use client';

import * as React from 'react';
import { CheckField, FormActions, FormError, TextField } from '@/components/data/forms';
import { LoadState } from '@/components/data/state';
import { apiFetch } from '@/lib/api-fetch';
import { useAction, useApi } from '@/lib/use-api';
import { useCorporation } from '../../use-corporation';

interface Seq {
  kind: 'invoice' | 'credit_note';
  prefix: string;
  padding: number;
  includeYear: boolean;
  nextValue: string;
}
const LABEL = { invoice: 'Invoices', credit_note: 'Credit notes' } as const;

function preview(s: { prefix: string; padding: number; includeYear: boolean }, next: string) {
  const year = new Date().getFullYear();
  return `${s.prefix}${s.includeYear ? `${year}-` : ''}${next.padStart(s.padding, '0')}`;
}

export function NumberingSection() {
  const corp = useCorporation();
  const api = useApi<{ items: Seq[] }>(corp ? corp.path('/numbering') : null);
  if (!corp) return null;
  const canWrite = corp.can('corporation.operational_settings');
  return (
    <section aria-labelledby="num-h" className="flex flex-col gap-3">
      <h2 id="num-h" className="t-section-title">
        Document numbering
      </h2>
      <p className="t-meta">
        Numbers are given out one at a time without gaps when a document is issued. Changing the
        format only affects documents issued from now on; the counter is not reset.
      </p>
      <LoadState loading={api.loading} error={api.error} hasData={!!api.data} onRetry={api.reload}>
        <div className="grid gap-6 md:grid-cols-2">
          {(api.data?.items ?? []).map((s) => (
            <NumberingForm key={s.kind} seq={s} canWrite={canWrite} onSaved={api.reload} />
          ))}
        </div>
      </LoadState>
    </section>
  );
}

function NumberingForm({
  seq,
  canWrite,
  onSaved,
}: {
  seq: Seq;
  canWrite: boolean;
  onSaved: () => void;
}) {
  const corp = useCorporation()!;
  const action = useAction();
  const [done, setDone] = React.useState(false);
  const [prefix, setPrefix] = React.useState(seq.prefix);
  const [padding, setPadding] = React.useState(String(seq.padding));
  const [year, setYear] = React.useState(seq.includeYear);

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setDone(false);
    const ok = await action.run(() =>
      apiFetch('PUT', corp.path('/numbering'), {
        kind: seq.kind,
        prefix: prefix.trim(),
        padding: Number(padding),
        includeYear: year,
      }),
    );
    if (ok) {
      setDone(true);
      onSaved();
    }
  }
  return (
    <form onSubmit={save} className="flex flex-col gap-3 rounded-lg border p-4" noValidate>
      <h3 className="font-medium">{LABEL[seq.kind]}</h3>
      <fieldset disabled={!canWrite || action.busy} className="flex flex-col gap-3">
        <TextField
          name={`prefix-${seq.kind}`}
          label="Prefix"
          value={prefix}
          onChange={(e) => setPrefix(e.target.value)}
          maxLength={12}
        />
        <TextField
          name={`padding-${seq.kind}`}
          label="Digits"
          type="number"
          min={1}
          max={10}
          value={padding}
          onChange={(e) => setPadding(e.target.value)}
        />
        <CheckField
          name={`year-${seq.kind}`}
          label="Include the year"
          checked={year}
          onChange={(e) => setYear(e.target.checked)}
        />
      </fieldset>
      <p className="t-meta">
        The next one will look like{' '}
        <strong className="num">
          {preview(
            { prefix, padding: Math.max(1, Number(padding) || 1), includeYear: year },
            seq.nextValue,
          )}
        </strong>
        .
      </p>
      <FormError message={action.error} />
      {done ? (
        <p role="status" className="t-meta">
          Saved.
        </p>
      ) : null}
      {canWrite ? <FormActions busy={action.busy} submitLabel="Save format" /> : null}
    </form>
  );
}
