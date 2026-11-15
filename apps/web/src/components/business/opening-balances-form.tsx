'use client';

import * as React from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { CheckField, FormActions, FormError, TextField } from '@/components/data/forms';
import { LoadState } from '@/components/data/state';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { inputClasses } from '@/components/ui/input';
import { apiFetch } from '@/lib/api-fetch';
import { useAction, useApi } from '@/lib/use-api';
import { cn } from '@/lib/utils';

interface Line {
  key: string;
  lineType: string;
  amount: string;
  bankAccountId: string;
  shareholderId: string;
  memo: string;
}
interface SavedSet {
  set: {
    id: string;
    asOfDate: string;
    status: string;
    deferredToAccountant: boolean;
    lines: {
      id: string;
      lineType: string;
      amount: string;
      bankAccountId: string | null;
      shareholderId: string | null;
      memo: string | null;
    }[];
  } | null;
}

const TYPES = [
  { value: 'bank_balance', label: 'Bank balance', kind: 'bank' },
  { value: 'card_balance_owing', label: 'Credit card balance owing', kind: 'bank' },
  { value: 'receivables', label: 'Money owed to you by clients', kind: 'none' },
  { value: 'gst_hst_payable', label: 'GST/HST you owe', kind: 'none' },
  { value: 'gst_hst_receivable', label: 'GST/HST refund due to you', kind: 'none' },
  { value: 'shareholder_loan_owed_to_shareholder', label: 'You owe a shareholder', kind: 'holder' },
  {
    value: 'shareholder_loan_owed_by_shareholder',
    label: 'A shareholder owes you',
    kind: 'holder',
  },
  { value: 'other_asset', label: 'Other asset', kind: 'none' },
  { value: 'other_liability', label: 'Other liability', kind: 'none' },
] as const;
const kindOf = (t: string) => TYPES.find((x) => x.value === t)?.kind ?? 'none';

/**
 * The opening-balance DRAFT: balances as of a start date. Saving changes nothing in your books; "Post to the books" (settings page only)
 * writes one opening entry. "I'll ask my accountant" saves the choice and leaves the figures for the Accountant to enter.
 */
export function OpeningBalancesForm({
  corporationPath,
  canEdit,
  canReadShareholders,
  canReadBankAccounts,
  today,
  onSaved,
  submitLabel = 'Save draft',
  allowPost = false,
}: {
  corporationPath: (suffix: string) => string;
  canEdit: boolean;
  canReadShareholders: boolean;
  canReadBankAccounts: boolean;
  today: string;
  onSaved?: () => void;
  submitLabel?: string;
  /** Show the "Post to the books" step (the settings page does; the setup wizard only saves the draft). */
  allowPost?: boolean;
}) {
  const saved = useApi<SavedSet>(corporationPath('/opening-balances'));
  const banks = useApi<{ items: { id: string; name: string; status: string }[] }>(
    canReadBankAccounts ? corporationPath('/bank-accounts') : null,
  );
  const holders = useApi<{ items: { id: string; name: string }[] }>(
    canReadShareholders ? corporationPath('/shareholders') : null,
  );
  const action = useAction();
  const [lines, setLines] = React.useState<Line[] | null>(null);
  const [deferred, setDeferred] = React.useState<boolean | null>(null);
  const [asOf, setAsOf] = React.useState<string | null>(null);
  const [done, setDone] = React.useState(false);

  const set = saved.data?.set;
  const posted = set?.status === 'posted';
  const rows: Line[] =
    lines ??
    (set?.lines ?? []).map((l) => ({
      key: l.id,
      lineType: l.lineType,
      amount: l.amount,
      bankAccountId: l.bankAccountId ?? '',
      shareholderId: l.shareholderId ?? '',
      memo: l.memo ?? '',
    }));
  const isDeferred = deferred ?? set?.deferredToAccountant ?? false;
  const date = asOf ?? set?.asOfDate ?? today;
  const update = (key: string, patch: Partial<Line>) =>
    setLines(rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setDone(false);
    const body = {
      asOfDate: date,
      deferredToAccountant: isDeferred,
      lines: rows.map((r) => ({
        lineType: r.lineType,
        amount: r.amount.trim(),
        ...(kindOf(r.lineType) === 'bank' ? { bankAccountId: r.bankAccountId || null } : {}),
        ...(kindOf(r.lineType) === 'holder' ? { shareholderId: r.shareholderId || null } : {}),
        ...(r.memo ? { memo: r.memo } : {}),
      })),
    };
    if (await action.run(() => apiFetch('PUT', corporationPath('/opening-balances'), body))) {
      setDone(true);
      setLines(null);
      saved.reload();
      onSaved?.();
    }
  }

  return (
    <LoadState
      loading={saved.loading}
      error={saved.error}
      hasData={!!saved.data}
      onRetry={saved.reload}
      rows={3}
    >
      <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
        {posted ? (
          <Alert tone="info">
            These opening balances have been posted and can no longer be changed here.
          </Alert>
        ) : (
          <Alert tone="info">
            This is a draft. Saving it does not change your books.
            {allowPost
              ? ' When the figures are right, post them: that writes one opening entry and the set can no longer be changed.'
              : ''}
          </Alert>
        )}
        <fieldset disabled={!canEdit || posted || action.busy} className="flex flex-col gap-4">
          <div className="max-w-xs">
            <TextField
              name="asOfDate"
              label="Balances as of *"
              type="date"
              value={date}
              onChange={(e) => setAsOf(e.target.value)}
              hint="Usually the day before your first day in NorthLedger."
              error={action.fields.asOfDate}
            />
          </div>
          <CheckField
            name="deferred"
            label="I'll ask my accountant"
            checked={isDeferred}
            onChange={(e) => setDeferred(e.target.checked)}
            hint="Save without figures. Your Accountant can enter them later."
          />
          {rows.map((r, i) => {
            const kind = kindOf(r.lineType);
            return (
              <div
                key={r.key}
                className="grid gap-3 rounded-md border border-border p-3 sm:grid-cols-[1.3fr_1.3fr_1fr_auto] sm:items-end"
              >
                <div className="flex flex-col gap-1.5">
                  <label htmlFor={`t-${r.key}`} className="text-sm font-medium">
                    Type
                  </label>
                  <select
                    id={`t-${r.key}`}
                    className={cn(inputClasses)}
                    value={r.lineType}
                    onChange={(e) =>
                      update(r.key, {
                        lineType: e.target.value,
                        bankAccountId: '',
                        shareholderId: '',
                      })
                    }
                  >
                    {TYPES.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>
                {kind === 'bank' ? (
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor={`a-${r.key}`} className="text-sm font-medium">
                      Account
                    </label>
                    <select
                      id={`a-${r.key}`}
                      className={cn(inputClasses)}
                      value={r.bankAccountId}
                      onChange={(e) => update(r.key, { bankAccountId: e.target.value })}
                      aria-invalid={!!action.fields[`lines.${i}.bankAccountId`]}
                    >
                      <option value="">Choose an account…</option>
                      {(banks.data?.items ?? [])
                        .filter((b) => b.status === 'active' || b.id === r.bankAccountId)
                        .map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name}
                          </option>
                        ))}
                    </select>
                  </div>
                ) : kind === 'holder' ? (
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor={`h-${r.key}`} className="text-sm font-medium">
                      Shareholder
                    </label>
                    <select
                      id={`h-${r.key}`}
                      className={cn(inputClasses)}
                      value={r.shareholderId}
                      onChange={(e) => update(r.key, { shareholderId: e.target.value })}
                    >
                      <option value="">Choose a shareholder…</option>
                      {(holders.data?.items ?? []).map((h) => (
                        <option key={h.id} value={h.id}>
                          {h.name}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <TextField
                    name={`memo-${r.key}`}
                    label="Note"
                    value={r.memo}
                    onChange={(e) => update(r.key, { memo: e.target.value })}
                    maxLength={200}
                  />
                )}
                <TextField
                  name={`amount-${r.key}`}
                  label="Amount ($)"
                  inputMode="decimal"
                  placeholder="0.00"
                  value={r.amount}
                  onChange={(e) => update(r.key, { amount: e.target.value })}
                  error={action.fields[`lines.${i}.amount`]}
                  className="num"
                />
                <Button
                  type="button"
                  variant="outline"
                  aria-label={`Remove line ${i + 1}`}
                  onClick={() => setLines(rows.filter((x) => x.key !== r.key))}
                >
                  <Trash2 aria-hidden />
                </Button>
              </div>
            );
          })}
          {rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {isDeferred
                ? 'No figures: your accountant will enter them.'
                : 'No balances added yet.'}
            </p>
          ) : null}
          <div>
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                setLines([
                  ...rows,
                  {
                    key: crypto.randomUUID(),
                    lineType: 'bank_balance',
                    amount: '',
                    bankAccountId: '',
                    shareholderId: '',
                    memo: '',
                  },
                ])
              }
            >
              <Plus aria-hidden /> Add a balance
            </Button>
          </div>
        </fieldset>
        <FormError message={action.error} />
        {done ? (
          <Alert tone="info" role="status">
            Draft saved.
          </Alert>
        ) : null}
        {canEdit && !posted ? <FormActions busy={action.busy} submitLabel={submitLabel} /> : null}
        {allowPost && canEdit && set && !posted && !isDeferred && lines === null && !done ? (
          <div className="flex flex-col gap-2">
            <Button
              type="button"
              variant="secondary"
              disabled={action.busy || rows.length === 0}
              onClick={async () => {
                if (
                  !window.confirm(
                    `Post these opening balances as of ${set.asOfDate}? This writes the opening entry to your books and cannot be edited afterwards (it can only be reversed by an adjustment).`,
                  )
                )
                  return;
                if (
                  await action.run(() =>
                    apiFetch('POST', corporationPath('/opening-balances/post'), { setId: set.id }),
                  )
                ) {
                  saved.reload();
                  onSaved?.();
                }
              }}
            >
              Post to the books
            </Button>
          </div>
        ) : null}
        {!canEdit ? (
          <p className="t-meta">Only an Owner, Admin or Accountant can enter opening balances.</p>
        ) : null}
      </form>
    </LoadState>
  );
}
