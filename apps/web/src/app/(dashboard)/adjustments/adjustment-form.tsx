'use client';

import * as React from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Money as DomainMoney } from '@northledger/domain/money';
import { FormActions, FormError, TextField } from '@/components/data/forms';
import { LoadState, PageIntro } from '@/components/data/state';
import { newId, todayIn } from '@/components/finance/status';
import { Money } from '@/components/financial/money';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { inputClasses } from '@/components/ui/input';
import { apiFetch } from '@/lib/api-fetch';
import { useAction, useApi } from '@/lib/use-api';
import { cn } from '@/lib/utils';
import { useCorporation } from '../use-corporation';

interface Account {
  id: string;
  code: string;
  name: string;
  isActive: boolean;
  allowManualPosting: boolean;
}
interface Row {
  key: string;
  accountId: string;
  debit: string;
  credit: string;
  memo: string;
}
const blank = (): Row => ({ key: newId(), accountId: '', debit: '', credit: '', memo: '' });

function total(rows: Row[], side: 'debit' | 'credit'): string | null {
  try {
    return DomainMoney.sum(
      rows.filter((r) => r[side].trim() !== '').map((r) => DomainMoney.parse(r[side].trim())),
    ).toString();
  } catch {
    return null;
  }
}

/**
 * A manual adjusting journal entry (Owner or Accountant). It balances, posts once (a retry of the same screen
 * sends the same request id) and can later be reversed by another adjustment, never edited.
 */
export function AdjustmentForm() {
  const corp = useCorporation();
  const accounts = useApi<{ items: Account[] }>(corp ? corp.path('/accounts') : null);
  const [rows, setRows] = React.useState<Row[]>([blank(), blank()]);
  const [requestId, setRequestId] = React.useState(() => newId());
  const [done, setDone] = React.useState<string | null>(null);
  const action = useAction();
  if (!corp) return null;
  const allowed = corp.can('journal.adjust');
  const options = (accounts.data?.items ?? []).filter((a) => a.isActive && a.allowManualPosting);
  const debit = total(rows, 'debit');
  const credit = total(rows, 'credit');
  const balanced =
    debit !== null && credit !== null && DomainMoney.parse(debit).equals(DomainMoney.parse(credit));
  const update = (key: string, patch: Partial<Row>) =>
    setRows(rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setDone(null);
    const form = e.currentTarget;
    const f = new FormData(form);
    const res = await action.run(() =>
      apiFetch<{ entryId: string }>('POST', corp!.path('/adjustments'), {
        requestId,
        entryDate: String(f.get('entryDate')),
        description: String(f.get('description')).trim(),
        lines: rows.map((r) => ({
          accountId: r.accountId,
          ...(r.debit.trim() ? { debit: r.debit.trim() } : {}),
          ...(r.credit.trim() ? { credit: r.credit.trim() } : {}),
          ...(r.memo.trim() ? { memo: r.memo.trim() } : {}),
        })),
      }),
    );
    if (res) {
      setDone('The adjustment was posted to the books.');
      setRows([blank(), blank()]);
      setRequestId(newId());
      form.reset();
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <PageIntro
        title="Adjusting entry"
        lead="Post a manual journal entry to correct or reclassify something that no other screen can. Each entry must balance, is dated into an open period, and cannot be edited afterwards; fix a mistake with another entry. Ask your accountant if you are unsure."
      />
      {!allowed ? (
        <Alert tone="info">Only an Owner or an Accountant can post adjusting entries.</Alert>
      ) : (
        <LoadState
          loading={accounts.loading}
          error={accounts.error}
          hasData={!!accounts.data}
          onRetry={accounts.reload}
        >
          <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
            <div className="grid gap-4 sm:grid-cols-[12rem_1fr]">
              <TextField
                name="entryDate"
                label="Date *"
                type="date"
                required
                defaultValue={todayIn(corp.timezone)}
              />
              <TextField name="description" label="What is this for? *" required minLength={5} />
            </div>
            <div className="flex flex-col gap-2" role="group" aria-label="Entry lines">
              {rows.map((r, i) => (
                <div
                  key={r.key}
                  className="grid gap-2 rounded-lg border p-3 sm:grid-cols-[1fr_8rem_8rem_auto]"
                >
                  <select
                    aria-label={`Line ${i + 1} account`}
                    className={cn(inputClasses)}
                    value={r.accountId}
                    onChange={(e) => update(r.key, { accountId: e.target.value })}
                  >
                    <option value="">Choose an account</option>
                    {options.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.code} {a.name}
                      </option>
                    ))}
                  </select>
                  <input
                    aria-label={`Line ${i + 1} debit`}
                    className={cn(inputClasses, 'text-right')}
                    inputMode="decimal"
                    placeholder="Debit"
                    value={r.debit}
                    onChange={(e) => update(r.key, { debit: e.target.value, credit: '' })}
                  />
                  <input
                    aria-label={`Line ${i + 1} credit`}
                    className={cn(inputClasses, 'text-right')}
                    inputMode="decimal"
                    placeholder="Credit"
                    value={r.credit}
                    onChange={(e) => update(r.key, { credit: e.target.value, debit: '' })}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label={`Remove line ${i + 1}`}
                    disabled={rows.length <= 2}
                    onClick={() => setRows(rows.filter((x) => x.key !== r.key))}
                  >
                    <Trash2 aria-hidden />
                  </Button>
                  <input
                    aria-label={`Line ${i + 1} note`}
                    className={cn(inputClasses, 'sm:col-span-4')}
                    placeholder="Note (optional)"
                    value={r.memo}
                    onChange={(e) => update(r.key, { memo: e.target.value })}
                  />
                </div>
              ))}
              <div>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setRows([...rows, blank()])}
                  disabled={rows.length >= 100}
                >
                  <Plus aria-hidden /> Add a line
                </Button>
              </div>
            </div>
            <p className="t-meta" role="status">
              Debits {debit ? <Money value={debit} /> : '—'} · Credits{' '}
              {credit ? <Money value={credit} /> : '—'} ·{' '}
              {balanced && debit !== '0.00' ? 'Balanced' : 'Debits and credits must be equal'}
            </p>
            <FormError message={action.error} />
            {done ? (
              <Alert tone="info" role="status">
                {done}
              </Alert>
            ) : null}
            <FormActions busy={action.busy} submitLabel="Post adjustment" />
          </form>
        </LoadState>
      )}
    </div>
  );
}
