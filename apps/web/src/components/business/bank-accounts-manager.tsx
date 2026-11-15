'use client';

import * as React from 'react';
import { Archive, Landmark, Pencil, Plus, RotateCcw } from 'lucide-react';
import {
  FormActions,
  FormError,
  SelectField,
  TextField,
  formValues,
} from '@/components/data/forms';
import { FormDialog } from '@/components/data/form-dialog';
import { LoadState } from '@/components/data/state';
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
import { apiFetch } from '@/lib/api-fetch';
import { CURRENCIES } from '@/lib/constants';
import { useAction, useApi } from '@/lib/use-api';

interface Account {
  id: string;
  name: string;
  accountType: 'chequing' | 'savings' | 'credit_card' | 'line_of_credit' | 'other';
  institution: string | null;
  lastFour: string | null;
  currency: string;
  status: 'active' | 'archived';
}
const TYPES = [
  { value: 'chequing', label: 'Chequing' },
  { value: 'savings', label: 'Savings' },
  { value: 'credit_card', label: 'Credit card' },
  { value: 'line_of_credit', label: 'Line of credit' },
  { value: 'other', label: 'Other' },
] as const;

/** The bank and card accounts the corporation uses. Only the last four digits are ever recorded. */
export function BankAccountsManager({
  corporationPath,
  canEdit,
  onChanged,
}: {
  corporationPath: (suffix: string) => string;
  canEdit: boolean;
  onChanged?: () => void;
}) {
  const api = useApi<{ items: Account[] }>(corporationPath('/bank-accounts'));
  const [editing, setEditing] = React.useState<Account | 'new' | null>(null);
  const action = useAction();
  const initial = editing && editing !== 'new' ? editing : undefined;
  const done = () => {
    api.reload();
    onChanged?.();
  };
  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = formValues(e.currentTarget);
    const body = {
      name: v.name,
      accountType: v.accountType,
      institution: v.institution ?? '',
      lastFour: v.lastFour ?? '',
      currency: v.currency,
    };
    const ok = await action.run(() =>
      initial
        ? apiFetch('PATCH', corporationPath(`/bank-accounts/${initial.id}`), body)
        : apiFetch('POST', corporationPath('/bank-accounts'), body),
    );
    if (ok) {
      setEditing(null);
      done();
    }
  }
  async function setStatus(a: Account, status: 'active' | 'archived') {
    if (
      await action.run(() =>
        apiFetch('PATCH', corporationPath(`/bank-accounts/${a.id}`), { status }),
      )
    )
      done();
  }
  return (
    <LoadState loading={api.loading} error={api.error} hasData={!!api.data} onRetry={api.reload}>
      <div className="flex flex-col gap-4">
        {canEdit ? (
          <div>
            <Button
              onClick={() => {
                action.reset();
                setEditing('new');
              }}
            >
              <Plus aria-hidden /> Add an account
            </Button>
          </div>
        ) : null}
        <FormError message={editing === null ? action.error : null} />
        {api.data && api.data.items.length === 0 ? (
          <EmptyState
            icon={<Landmark aria-hidden />}
            title="No accounts recorded"
            description="Add the chequing, savings and credit card accounts the corporation uses. Only a name, a type and the last four digits are stored: never a full account number."
            action={
              canEdit ? (
                <Button onClick={() => setEditing('new')}>
                  <Plus aria-hidden /> Add an account
                </Button>
              ) : undefined
            }
          />
        ) : (
          <Table label="Bank and card accounts">
            <TableHeader>
              <TableRow>
                <TableHead>Account</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Last four</TableHead>
                <TableHead>Status</TableHead>
                {canEdit ? <TableHead className="text-right">Actions</TableHead> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {api.data?.items.map((a) => (
                <TableRow key={a.id}>
                  <TableCell>
                    <div className="font-medium">{a.name}</div>
                    {a.institution ? (
                      <div className="text-xs text-muted-foreground">{a.institution}</div>
                    ) : null}
                  </TableCell>
                  <TableCell>{TYPES.find((t) => t.value === a.accountType)?.label}</TableCell>
                  <TableCell className="num">{a.lastFour ? `•••• ${a.lastFour}` : '—'}</TableCell>
                  <TableCell>
                    <StatusBadge tone={a.status === 'active' ? 'positive' : 'neutral'}>
                      {a.status === 'active' ? 'Active' : 'Archived'}
                    </StatusBadge>
                  </TableCell>
                  {canEdit ? (
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          aria-label={`Edit ${a.name}`}
                          onClick={() => {
                            action.reset();
                            setEditing(a);
                          }}
                        >
                          <Pencil aria-hidden />
                        </Button>
                        {a.status === 'active' ? (
                          <Button
                            size="sm"
                            variant="outline"
                            aria-label={`Archive ${a.name}`}
                            onClick={() =>
                              window.confirm(`Archive ${a.name}?`) && setStatus(a, 'archived')
                            }
                          >
                            <Archive aria-hidden />
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="outline"
                            aria-label={`Restore ${a.name}`}
                            onClick={() => setStatus(a, 'active')}
                          >
                            <RotateCcw aria-hidden />
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  ) : null}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>
      <FormDialog
        open={editing !== null}
        onOpenChange={(o) => !o && setEditing(null)}
        title={initial ? 'Edit account' : 'Add an account'}
      >
        <form onSubmit={save} className="flex flex-col gap-4" noValidate>
          <TextField
            name="name"
            label="Account name *"
            placeholder="Business chequing"
            defaultValue={initial?.name}
            required
            maxLength={100}
            error={action.fields.name}
            autoFocus
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField
              name="accountType"
              label="Type *"
              defaultValue={initial?.accountType ?? 'chequing'}
              options={TYPES}
              error={action.fields.accountType}
            />
            <TextField
              name="institution"
              label="Institution"
              defaultValue={initial?.institution ?? ''}
              error={action.fields.institution}
            />
            <TextField
              name="lastFour"
              label="Last four digits"
              inputMode="numeric"
              maxLength={4}
              hint="Only the last four. Never the full number."
              defaultValue={initial?.lastFour ?? ''}
              error={action.fields.lastFour}
            />
            <SelectField
              name="currency"
              label="Currency"
              defaultValue={initial?.currency ?? 'CAD'}
              options={CURRENCIES}
              error={action.fields.currency}
            />
          </div>
          <FormError message={action.error} />
          <FormActions
            busy={action.busy}
            submitLabel={initial ? 'Save account' : 'Add account'}
            onCancel={() => setEditing(null)}
          />
        </form>
      </FormDialog>
    </LoadState>
  );
}
