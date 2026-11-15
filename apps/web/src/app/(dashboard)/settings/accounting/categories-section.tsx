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

interface Category {
  id: string;
  name: string;
  groupName: string;
  ledgerAccountId: string;
  isMeal: boolean;
  defaultClassification: string;
  isSystem: boolean;
  status: string;
}
interface Account {
  id: string;
  code: string;
  name: string;
  accountType: string;
  isSystem: boolean;
  isActive: boolean;
}

export function CategoriesSection() {
  const corp = useCorporation();
  const api = useApi<{ items: Category[] }>(corp ? corp.path('/expense-categories') : null);
  const accounts = useApi<{ items: Account[] }>(corp ? corp.path('/accounts') : null);
  const [dialog, setDialog] = React.useState<'new' | Category | null>(null);
  const action = useAction();
  if (!corp) return null;
  const canWrite = corp.can('expense.write');
  const editing = dialog !== 'new' && dialog !== null ? dialog : null;
  const accountName = (id: string) => {
    const a = accounts.data?.items.find((x) => x.id === id);
    return a ? `${a.code} ${a.name}` : '';
  };
  const options = (accounts.data?.items ?? [])
    .filter(
      (a) =>
        a.accountType === 'expense' &&
        !a.isSystem &&
        (a.isActive || a.id === editing?.ledgerAccountId),
    )
    .map((a) => ({ value: a.id, label: `${a.code} ${a.name}` }));

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = formValues(e.currentTarget);
    const body = {
      name: v.name,
      groupName: v.groupName,
      ledgerAccountId: v.ledgerAccountId,
      isMeal: v.isMeal === 'on',
      defaultClassification: v.defaultClassification,
      status: v.archived === 'on' ? 'archived' : 'active',
    };
    const ok = await action.run(() =>
      editing
        ? apiFetch('PUT', corp!.path(`/expense-categories/${editing.id}`), body)
        : apiFetch('POST', corp!.path('/expense-categories'), body),
    );
    if (ok) {
      setDialog(null);
      api.reload();
    }
  }

  return (
    <section aria-labelledby="cat-h" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="cat-h" className="t-section-title">
          Expense categories
        </h2>
        {canWrite ? (
          <Button
            variant="secondary"
            onClick={() => {
              action.reset();
              setDialog('new');
            }}
          >
            <Plus aria-hidden /> Add a category
          </Button>
        ) : null}
      </div>
      <p className="t-meta">
        Each category posts to one expense account. Marking a category as meals applies the meals
        rules to its expenses (a partial credit and a review flag, estimates only).
      </p>
      <LoadState loading={api.loading} error={api.error} hasData={!!api.data} onRetry={api.reload}>
        <Table label="Expense categories">
          <TableHeader>
            <TableRow>
              <TableHead>Group</TableHead>
              <TableHead>Category</TableHead>
              <TableHead>Account</TableHead>
              <TableHead>Treatment</TableHead>
              <TableHead>Status</TableHead>
              {canWrite ? (
                <TableHead className="text-right">
                  <span className="sr-only">Actions</span>
                </TableHead>
              ) : null}
            </TableRow>
          </TableHeader>
          <TableBody>
            {(api.data?.items ?? []).map((c) => (
              <TableRow key={c.id}>
                <TableCell>{c.groupName}</TableCell>
                <TableCell className="font-medium">{c.name}</TableCell>
                <TableCell>{accountName(c.ledgerAccountId)}</TableCell>
                <TableCell>
                  {c.isMeal ? 'Meals · ' : ''}
                  {c.defaultClassification === 'capital' ? 'Capital' : 'Operating'}
                </TableCell>
                <TableCell>
                  <StatusBadge tone={c.status === 'active' ? 'positive' : 'neutral'}>
                    {c.status === 'active' ? 'Active' : 'Archived'}
                  </StatusBadge>
                </TableCell>
                {canWrite ? (
                  <TableCell className="text-right">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        action.reset();
                        setDialog(c);
                      }}
                    >
                      Edit
                    </Button>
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
        title={editing ? 'Edit category' : 'Add a category'}
      >
        <form key={editing?.id ?? 'new'} onSubmit={save} className="flex flex-col gap-4">
          <FormError message={action.error} />
          <TextField name="name" label="Name *" required defaultValue={editing?.name ?? ''} />
          <TextField
            name="groupName"
            label="Group *"
            required
            defaultValue={editing?.groupName ?? ''}
          />
          <SelectField
            name="ledgerAccountId"
            label="Posts to *"
            required
            placeholder="Choose an expense account"
            options={options}
            defaultValue={editing?.ledgerAccountId ?? ''}
          />
          <SelectField
            name="defaultClassification"
            label="Usually *"
            options={[
              { value: 'operating', label: 'An operating expense' },
              { value: 'capital', label: 'A capital purchase (goes to the asset register)' },
            ]}
            defaultValue={editing?.defaultClassification ?? 'operating'}
          />
          <CheckField
            name="isMeal"
            label="Meals and entertainment"
            defaultChecked={editing?.isMeal}
          />
          {editing ? (
            <CheckField
              name="archived"
              label="Archived"
              hint="An archived category cannot be chosen for new expenses."
              defaultChecked={editing.status === 'archived'}
            />
          ) : null}
          <FormActions busy={action.busy} submitLabel="Save" onCancel={() => setDialog(null)} />
        </form>
      </FormDialog>
    </section>
  );
}
