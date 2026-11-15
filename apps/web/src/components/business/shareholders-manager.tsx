'use client';

import * as React from 'react';
import { Archive, Pencil, Plus, RotateCcw, PieChart } from 'lucide-react';
import { CheckField, FormActions, FormError, TextField, formValues } from '@/components/data/forms';
import { FormDialog } from '@/components/data/form-dialog';
import { LoadState } from '@/components/data/state';
import { Alert } from '@/components/ui/alert';
import { StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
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
import { formatDate } from '@/lib/format';
import { useAction, useApi } from '@/lib/use-api';

interface Holding {
  id: string;
  shareClass: string;
  classIsVoting: boolean;
  ownershipPercentage: string;
  effectiveFrom: string;
  effectiveTo: string | null;
}
interface Shareholder {
  id: string;
  name: string;
  status: 'active' | 'archived';
  holdings: Holding[];
}

const trimPct = (p: string) => p.replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');

/** Shareholders and their dated holdings. A change in percentage adds a record; the person and their loan account continue. */
export function ShareholdersManager({
  corporationPath,
  canEdit,
  today,
  onChanged,
}: {
  corporationPath: (suffix: string) => string;
  canEdit: boolean;
  today: string;
  onChanged?: () => void;
}) {
  const api = useApi<{ items: Shareholder[]; advisories: string[]; asOf: string }>(
    corporationPath('/shareholders'),
  );
  const [adding, setAdding] = React.useState(false);
  const [renaming, setRenaming] = React.useState<Shareholder | null>(null);
  const [holdingFor, setHoldingFor] = React.useState<Shareholder | null>(null);
  const action = useAction();
  const done = () => {
    api.reload();
    onChanged?.();
  };

  async function create(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = formValues(e.currentTarget);
    const body = {
      name: v.name,
      ...(v.shareClass
        ? {
            holding: {
              shareClass: v.shareClass,
              isVoting: new FormData(e.currentTarget).get('isVoting') === 'on',
              ownershipPercentage: v.ownershipPercentage,
              effectiveFrom: v.effectiveFrom,
            },
          }
        : {}),
    };
    if (await action.run(() => apiFetch('POST', corporationPath('/shareholders'), body))) {
      setAdding(false);
      done();
    }
  }
  async function rename(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!renaming) return;
    const v = formValues(e.currentTarget);
    if (
      await action.run(() =>
        apiFetch('PATCH', corporationPath(`/shareholders/${renaming.id}`), { name: v.name }),
      )
    ) {
      setRenaming(null);
      done();
    }
  }
  async function addHolding(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!holdingFor) return;
    const v = formValues(e.currentTarget);
    const body = {
      shareClass: v.shareClass,
      isVoting: new FormData(e.currentTarget).get('isVoting') === 'on',
      ownershipPercentage: v.ownershipPercentage,
      effectiveFrom: v.effectiveFrom,
    };
    if (
      await action.run(() =>
        apiFetch('POST', corporationPath(`/shareholders/${holdingFor.id}/holdings`), body),
      )
    ) {
      setHoldingFor(null);
      done();
    }
  }
  async function setStatus(s: Shareholder, status: 'active' | 'archived') {
    if (
      await action.run(() =>
        apiFetch('PATCH', corporationPath(`/shareholders/${s.id}`), { status }),
      )
    )
      done();
  }

  const holdingFields = (initial?: { shareClass?: string; voting?: boolean }) => (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          name="shareClass"
          label="Share class *"
          placeholder="Common"
          defaultValue={initial?.shareClass}
          maxLength={60}
          error={action.fields.shareClass ?? action.fields['holding.shareClass']}
        />
        <TextField
          name="ownershipPercentage"
          label="Ownership % *"
          inputMode="decimal"
          placeholder="100"
          hint="Up to four decimals."
          error={action.fields.ownershipPercentage ?? action.fields['holding.ownershipPercentage']}
        />
        <TextField
          name="effectiveFrom"
          label="Effective from *"
          type="date"
          defaultValue={today}
          error={action.fields.effectiveFrom ?? action.fields['holding.effectiveFrom']}
        />
      </div>
      <CheckField
        name="isVoting"
        label="This class is voting"
        defaultChecked={initial?.voting ?? true}
      />
    </>
  );

  return (
    <LoadState loading={api.loading} error={api.error} hasData={!!api.data} onRetry={api.reload}>
      <div className="flex flex-col gap-4">
        {canEdit ? (
          <div>
            <Button
              onClick={() => {
                action.reset();
                setAdding(true);
              }}
            >
              <Plus aria-hidden /> Add a shareholder
            </Button>
          </div>
        ) : null}
        <FormError message={!adding && !renaming && !holdingFor ? action.error : null} />
        {api.data?.advisories.map((a) => (
          <Alert key={a} tone="info" role="status">
            {a}
          </Alert>
        ))}
        {api.data && api.data.items.length === 0 ? (
          <EmptyState
            icon={<PieChart aria-hidden />}
            title="No shareholders recorded"
            description="Record who owns the corporation: name, share class and ownership percentage. Dividends and shareholder loans will refer to these records."
            action={
              canEdit ? (
                <Button onClick={() => setAdding(true)}>
                  <Plus aria-hidden /> Add a shareholder
                </Button>
              ) : undefined
            }
          />
        ) : (
          api.data?.items.map((s) => {
            const current = s.holdings.filter(
              (h) => h.effectiveTo === null || h.effectiveTo >= today,
            );
            return (
              <Card key={s.id}>
                <CardHeader className="flex-row flex-wrap items-center justify-between gap-2">
                  <CardTitle className="flex flex-wrap items-center gap-2">
                    {s.name}
                    {s.status === 'archived' ? (
                      <StatusBadge tone="neutral">Archived</StatusBadge>
                    ) : null}
                  </CardTitle>
                  {canEdit ? (
                    <div className="flex flex-wrap gap-1.5">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          action.reset();
                          setHoldingFor(s);
                        }}
                      >
                        <Plus aria-hidden /> Record a holding
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        aria-label={`Rename ${s.name}`}
                        onClick={() => {
                          action.reset();
                          setRenaming(s);
                        }}
                      >
                        <Pencil aria-hidden />
                      </Button>
                      {s.status === 'active' ? (
                        <Button
                          size="sm"
                          variant="outline"
                          aria-label={`Archive ${s.name}`}
                          onClick={() =>
                            window.confirm(`Archive ${s.name}? Their history is kept.`) &&
                            setStatus(s, 'archived')
                          }
                        >
                          <Archive aria-hidden />
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="outline"
                          aria-label={`Restore ${s.name}`}
                          onClick={() => setStatus(s, 'active')}
                        >
                          <RotateCcw aria-hidden />
                        </Button>
                      )}
                    </div>
                  ) : null}
                </CardHeader>
                <CardContent>
                  {s.holdings.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      No holdings recorded for this shareholder.
                    </p>
                  ) : (
                    <Table label={`Holdings of ${s.name}`}>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Share class</TableHead>
                          <TableHead numeric>Ownership</TableHead>
                          <TableHead>From</TableHead>
                          <TableHead>To</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {s.holdings.map((h) => (
                          <TableRow key={h.id}>
                            <TableCell>
                              {h.shareClass}
                              {h.classIsVoting ? '' : ' (non-voting)'}
                              {current.includes(h) ? (
                                <>
                                  {' '}
                                  <StatusBadge tone="info">Current</StatusBadge>
                                </>
                              ) : null}
                            </TableCell>
                            <TableCell numeric>{trimPct(h.ownershipPercentage)}%</TableCell>
                            <TableCell>{formatDate(h.effectiveFrom)}</TableCell>
                            <TableCell>{h.effectiveTo ? formatDate(h.effectiveTo) : '—'}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  )}
                </CardContent>
              </Card>
            );
          })
        )}
      </div>
      <FormDialog
        open={adding}
        onOpenChange={setAdding}
        title="Add a shareholder"
        description="You can add the first holding now or record it later."
      >
        <form onSubmit={create} className="flex flex-col gap-4" noValidate>
          <TextField
            name="name"
            label="Name *"
            required
            maxLength={200}
            error={action.fields.name}
            autoFocus
          />
          {holdingFields()}
          <p className="t-meta">
            Leave the share class empty to add the person without a holding for now.
          </p>
          <FormError message={action.error} />
          <FormActions
            busy={action.busy}
            submitLabel="Add shareholder"
            onCancel={() => setAdding(false)}
          />
        </form>
      </FormDialog>
      <FormDialog
        open={renaming !== null}
        onOpenChange={(o) => !o && setRenaming(null)}
        title="Rename shareholder"
      >
        <form onSubmit={rename} className="flex flex-col gap-4" noValidate>
          <TextField
            name="name"
            label="Name *"
            defaultValue={renaming?.name}
            required
            maxLength={200}
            error={action.fields.name}
            autoFocus
          />
          <FormError message={action.error} />
          <FormActions busy={action.busy} submitLabel="Save" onCancel={() => setRenaming(null)} />
        </form>
      </FormDialog>
      <FormDialog
        open={holdingFor !== null}
        onOpenChange={(o) => !o && setHoldingFor(null)}
        title={`Record a holding for ${holdingFor?.name ?? ''}`}
        description="A new holding of a share class ends the previous holding of that class the day before it starts."
      >
        <form onSubmit={addHolding} className="flex flex-col gap-4" noValidate>
          {holdingFields()}
          <FormError message={action.error} />
          <FormActions
            busy={action.busy}
            submitLabel="Save holding"
            onCancel={() => setHoldingFor(null)}
          />
        </form>
      </FormDialog>
    </LoadState>
  );
}
