'use client';

import * as React from 'react';
import { Plus } from 'lucide-react';
import { FormDialog } from '@/components/data/form-dialog';
import {
  CheckField,
  FormActions,
  FormError,
  SelectField,
  TextField,
  formValues,
} from '@/components/data/forms';
import { LoadState } from '@/components/data/state';
import { StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { apiFetch } from '@/lib/api-fetch';
import { useAction, useApi } from '@/lib/use-api';
import { useCorporation } from '../../use-corporation';

interface Account {
  id: string;
  code: string;
  name: string;
  accountType: string;
  gifiCode: string | null;
  isSystem: boolean;
  isActive: boolean;
}
const TYPES = [
  { value: 'asset', label: 'Asset' },
  { value: 'liability', label: 'Liability' },
  { value: 'equity', label: 'Equity' },
  { value: 'revenue', label: 'Revenue' },
  { value: 'expense', label: 'Expense' },
];

export function ChartSection() {
  const corp = useCorporation();
  const api = useApi<{ items: Account[] }>(corp ? corp.path('/accounts') : null);
  const [dialog, setDialog] = React.useState<'new' | Account | null>(null);
  const action = useAction();
  if (!corp) return null;
  const canWrite = corp.can('corporation.operational_settings');

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = formValues(e.currentTarget);
    const editing = dialog !== 'new' && dialog !== null ? dialog : null;
    const ok = await action.run(() =>
      editing
        ? apiFetch('PUT', corp!.path(`/accounts/${editing.id}`), {
            name: v.name,
            isActive: v.isActive === 'on',
            gifiCode: v.gifiCode ? v.gifiCode : null,
          })
        : apiFetch('POST', corp!.path('/accounts'), {
            code: v.code,
            name: v.name,
            accountType: v.accountType,
            gifiCode: v.gifiCode ? v.gifiCode : null,
          }),
    );
    if (ok) {
      setDialog(null);
      api.reload();
    }
  }

  const editing = dialog !== 'new' && dialog !== null ? dialog : null;
  return (
    <section aria-labelledby="chart-h" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="chart-h" className="t-section-title">
          Chart of accounts
        </h2>
        {canWrite ? (
          <Button
            variant="secondary"
            onClick={() => {
              action.reset();
              setDialog('new');
            }}
          >
            <Plus aria-hidden /> Add an account
          </Button>
        ) : null}
      </div>
      <p className="t-meta">
        System accounts are required by the books and cannot be changed. GIFI codes are optional.
        The codes shown for the standard accounts are suggestions taken from the CRA guide RC4088
        (Rev. 23); confirm them with your accountant, and change or clear any that do not fit.
      </p>
      <LoadState loading={api.loading} error={api.error} hasData={!!api.data} onRetry={api.reload}>
        <Table label="Chart of accounts">
          <TableHeader>
            <TableRow>
              <TableHead>Code</TableHead>
              <TableHead>Name</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>GIFI</TableHead>
              <TableHead>Status</TableHead>
              {canWrite ? (
                <TableHead className="text-right">
                  <span className="sr-only">Actions</span>
                </TableHead>
              ) : null}
            </TableRow>
          </TableHeader>
          <TableBody>
            {(api.data?.items ?? []).map((a) => (
              <TableRow key={a.id}>
                <TableCell className="num">{a.code}</TableCell>
                <TableCell className="font-medium">{a.name}</TableCell>
                <TableCell className="capitalize">{a.accountType}</TableCell>
                <TableCell className="num">{a.gifiCode ?? '—'}</TableCell>
                <TableCell>
                  <StatusBadge tone={a.isActive ? 'positive' : 'neutral'}>
                    {a.isActive ? 'Active' : 'Inactive'}
                  </StatusBadge>
                  {a.isSystem ? <span className="t-meta ml-2">System</span> : null}
                </TableCell>
                {canWrite ? (
                  <TableCell className="text-right">
                    {a.isSystem ? null : (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          action.reset();
                          setDialog(a);
                        }}
                      >
                        Edit
                      </Button>
                    )}
                  </TableCell>
                ) : null}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </LoadState>
      <FormDialog
        open={dialog !== null}
        onOpenChange={(o) => !o && setDialog(null)}
        title={editing ? `Edit ${editing.code}` : 'Add an account'}
      >
        <form key={editing?.id ?? 'new'} onSubmit={save} className="flex flex-col gap-4">
          <FormError message={action.error} />
          {editing ? null : (
            <>
              <TextField
                name="code"
                label="Account number *"
                required
                inputMode="numeric"
                hint="4 to 6 digits, not already used."
              />
              <SelectField name="accountType" label="Type *" required options={TYPES} />
            </>
          )}
          <TextField name="name" label="Name *" required defaultValue={editing?.name ?? ''} />
          <TextField
            name="gifiCode"
            label="GIFI code"
            inputMode="numeric"
            hint="Optional, four digits."
            defaultValue={editing?.gifiCode ?? ''}
          />
          {editing ? (
            <CheckField
              name="isActive"
              label="Active"
              hint="An inactive account cannot be used for new entries; its history stays."
              defaultChecked={editing.isActive}
            />
          ) : null}
          <FormActions busy={action.busy} submitLabel="Save" onCancel={() => setDialog(null)} />
        </form>
      </FormDialog>
    </section>
  );
}
