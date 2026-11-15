'use client';

import * as React from 'react';
import { Archive, Pencil, Plus, RotateCcw, Search, Store } from 'lucide-react';
import { FormDialog } from '@/components/data/form-dialog';
import { AreaField, FormActions, FormError, TextField, formValues } from '@/components/data/forms';
import { LoadState, PageIntro, Pager } from '@/components/data/state';
import { StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Input, inputClasses } from '@/components/ui/input';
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
import { useDebounced } from '@/lib/use-debounced';
import { cn } from '@/lib/utils';
import { useCorporation } from '../use-corporation';

interface Supplier {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  website: string | null;
  taxNumber: string | null;
  notes: string | null;
  status: 'active' | 'archived';
}
const LIMIT = 25;

export function SuppliersList() {
  const corp = useCorporation();
  const [q, setQ] = React.useState('');
  const [status, setStatus] = React.useState<'active' | 'archived' | 'all'>('active');
  const [offset, setOffset] = React.useState(0);
  const [editing, setEditing] = React.useState<Supplier | 'new' | null>(null);
  const term = useDebounced(q.trim(), 300);
  const query = new URLSearchParams({
    status,
    limit: String(LIMIT),
    offset: String(offset),
    ...(term ? { q: term } : {}),
  });
  const api = useApi<{ items: Supplier[]; total: number }>(
    corp ? corp.path(`/suppliers?${query}`) : null,
  );
  const action = useAction();
  if (!corp) return null;
  const canWrite = corp.can('supplier.write');
  const canArchive = corp.can('record.archive');
  const filtered = term !== '' || status !== 'active';
  const initial = editing && editing !== 'new' ? editing : undefined;

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = formValues(e.currentTarget);
    const body = {
      name: v.name,
      email: v.email ?? '',
      phone: v.phone ?? '',
      website: v.website ?? '',
      taxNumber: v.taxNumber ?? '',
      notes: v.notes ?? '',
    };
    const ok = await action.run(() =>
      initial
        ? apiFetch('PATCH', corp!.path(`/suppliers/${initial.id}`), body)
        : apiFetch('POST', corp!.path('/suppliers'), body),
    );
    if (ok) {
      setEditing(null);
      api.reload();
    }
  }
  async function setSupplierStatus(s: Supplier, next: 'active' | 'archived') {
    if (
      await action.run(() => apiFetch('PATCH', corp!.path(`/suppliers/${s.id}`), { status: next }))
    )
      api.reload();
  }

  return (
    <div className="flex flex-col gap-6">
      <PageIntro
        title="Suppliers"
        lead="The businesses you buy from. Expenses will pick a supplier from this list instead of free text, so the same supplier is never typed two ways."
        actions={
          canWrite ? (
            <Button
              onClick={() => {
                action.reset();
                setEditing('new');
              }}
            >
              <Plus aria-hidden /> New supplier
            </Button>
          ) : null
        }
      />
      <div className="flex flex-wrap gap-3">
        <div className="relative min-w-56 flex-1 sm:max-w-sm">
          <Search
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="search"
            aria-label="Search suppliers"
            placeholder="Search by name, email or GST/HST number"
            className="pl-9"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setOffset(0);
            }}
          />
        </div>
        <select
          aria-label="Show"
          className={cn(inputClasses, 'w-auto')}
          value={status}
          onChange={(e) => {
            setStatus(e.target.value as typeof status);
            setOffset(0);
          }}
        >
          <option value="active">Active suppliers</option>
          <option value="archived">Archived suppliers</option>
          <option value="all">All suppliers</option>
        </select>
      </div>
      <FormError message={editing === null ? action.error : null} />
      <LoadState loading={api.loading} error={api.error} hasData={!!api.data} onRetry={api.reload}>
        {api.data && api.data.items.length === 0 ? (
          <EmptyState
            icon={<Store aria-hidden />}
            title={filtered ? 'No suppliers match' : 'No suppliers yet'}
            description={
              filtered
                ? 'Try a different search or filter.'
                : 'Add the businesses you buy from. You can record their GST/HST number so it is on file when you claim input tax credits.'
            }
            action={
              canWrite && !filtered ? (
                <Button onClick={() => setEditing('new')}>
                  <Plus aria-hidden /> New supplier
                </Button>
              ) : undefined
            }
          />
        ) : api.data ? (
          <>
            <Table label="Suppliers">
              <TableHeader>
                <TableRow>
                  <TableHead>Supplier</TableHead>
                  <TableHead>Contact</TableHead>
                  <TableHead>GST/HST number</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {api.data.items.map((s) => (
                  <TableRow key={s.id}>
                    <TableCell className="font-medium">{s.name}</TableCell>
                    <TableCell>
                      {s.email ?? s.phone ?? <span className="text-muted-foreground">—</span>}
                    </TableCell>
                    <TableCell className="num">
                      {s.taxNumber ?? <span className="text-muted-foreground">Not recorded</span>}
                    </TableCell>
                    <TableCell>
                      <StatusBadge tone={s.status === 'active' ? 'positive' : 'neutral'}>
                        {s.status === 'active' ? 'Active' : 'Archived'}
                      </StatusBadge>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1.5">
                        {canWrite ? (
                          <Button
                            size="sm"
                            variant="outline"
                            aria-label={`Edit ${s.name}`}
                            onClick={() => {
                              action.reset();
                              setEditing(s);
                            }}
                          >
                            <Pencil aria-hidden />
                          </Button>
                        ) : null}
                        {canArchive ? (
                          s.status === 'active' ? (
                            <Button
                              size="sm"
                              variant="outline"
                              aria-label={`Archive ${s.name}`}
                              disabled={action.busy}
                              onClick={() =>
                                window.confirm(`Archive ${s.name}? Past records keep it.`) &&
                                setSupplierStatus(s, 'archived')
                              }
                            >
                              <Archive aria-hidden />
                            </Button>
                          ) : (
                            <Button
                              size="sm"
                              variant="outline"
                              aria-label={`Restore ${s.name}`}
                              disabled={action.busy}
                              onClick={() => setSupplierStatus(s, 'active')}
                            >
                              <RotateCcw aria-hidden />
                            </Button>
                          )
                        ) : null}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <Pager offset={offset} limit={LIMIT} total={api.data.total} onChange={setOffset} />
          </>
        ) : null}
      </LoadState>
      <FormDialog
        open={editing !== null}
        onOpenChange={(o) => !o && setEditing(null)}
        title={initial ? 'Edit supplier' : 'New supplier'}
      >
        <form onSubmit={save} className="flex flex-col gap-4" noValidate>
          <TextField
            name="name"
            label="Supplier name *"
            defaultValue={initial?.name}
            required
            maxLength={200}
            error={action.fields.name}
            autoFocus
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              name="email"
              label="Email"
              type="email"
              defaultValue={initial?.email ?? ''}
              error={action.fields.email}
            />
            <TextField
              name="phone"
              label="Phone"
              defaultValue={initial?.phone ?? ''}
              error={action.fields.phone}
            />
            <TextField
              name="website"
              label="Website"
              placeholder="https://"
              defaultValue={initial?.website ?? ''}
              error={action.fields.website}
            />
            <TextField
              name="taxNumber"
              label="GST/HST number"
              hint="If you know it."
              defaultValue={initial?.taxNumber ?? ''}
              error={action.fields.taxNumber}
            />
          </div>
          <AreaField
            name="notes"
            label="Notes"
            defaultValue={initial?.notes ?? ''}
            maxLength={4000}
            error={action.fields.notes}
          />
          <FormError message={action.error} />
          <FormActions
            busy={action.busy}
            submitLabel={initial ? 'Save supplier' : 'Create supplier'}
            onCancel={() => setEditing(null)}
          />
        </form>
      </FormDialog>
    </div>
  );
}
