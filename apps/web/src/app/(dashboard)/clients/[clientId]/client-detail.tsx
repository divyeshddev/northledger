'use client';

import * as React from 'react';
import Link from 'next/link';
import { Archive, ArrowLeft, Pencil, Plus, RotateCcw, Star, Trash2 } from 'lucide-react';
import {
  CONTRACT_STATUS_LABEL,
  CONTRACT_TYPE_LABEL,
  type ContractStatus,
  type ContractType,
} from '@northledger/domain/business';
import { ActivityList } from '@/components/data/activity-list';
import { FormDialog } from '@/components/data/form-dialog';
import { FormActions, FormError, TextField, formValues } from '@/components/data/forms';
import { LinkedDocuments } from '@/components/data/linked-documents';
import { LoadState } from '@/components/data/state';
import { Money } from '@/components/financial/money';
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { apiFetch } from '@/lib/api-fetch';
import { formatDate } from '@/lib/format';
import { useAction, useApi } from '@/lib/use-api';
import { useCorporation } from '../../use-corporation';
import { ClientForm, type ClientRecord } from '../client-form';

interface Contact {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  position: string | null;
  isPrimary: boolean;
}
interface ContractRow {
  id: string;
  contractNumber: string;
  title: string;
  contractType: ContractType;
  status: ContractStatus;
  hourlyRate: string | null;
  dailyRate: string | null;
  fixedAmount: string | null;
  monthlyRetainer: string | null;
  endDate: string | null;
}
type ClientDetailData = ClientRecord & { contacts: Contact[]; contracts: ContractRow[] };

const rateOf = (c: ContractRow) =>
  c.hourlyRate
    ? { v: c.hourlyRate, unit: '/ hour' }
    : c.dailyRate
      ? { v: c.dailyRate, unit: '/ day' }
      : c.monthlyRetainer
        ? { v: c.monthlyRetainer, unit: '/ month' }
        : c.fixedAmount
          ? { v: c.fixedAmount, unit: 'fixed' }
          : null;

export function ClientDetail({ clientId }: { clientId: string }) {
  const corp = useCorporation();
  const api = useApi<ClientDetailData>(corp ? corp.path(`/clients/${clientId}`) : null);
  const [editing, setEditing] = React.useState(false);
  const status = useAction();
  if (!corp) return null;
  const c = api.data;
  const canWrite = corp.can('client.write');
  const canArchive = corp.can('record.archive');

  async function setStatus(next: 'active' | 'archived') {
    const ok = await status.run(() =>
      apiFetch('PATCH', corp!.path(`/clients/${clientId}`), { status: next }),
    );
    if (ok) api.reload();
  }

  return (
    <div className="flex flex-col gap-6">
      <Link
        href="/clients"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground underline-offset-4 hover:underline"
      >
        <ArrowLeft aria-hidden className="size-4" /> All clients
      </Link>
      <LoadState
        loading={api.loading}
        error={api.error}
        hasData={!!c}
        onRetry={api.reload}
        rows={3}
      >
        {c ? (
          <>
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex min-w-0 flex-col gap-2">
                <h1 className="t-page-title">{c.name}</h1>
                <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                  {c.companyName ? <span>{c.companyName}</span> : null}
                  <StatusBadge tone={c.status === 'active' ? 'positive' : 'neutral'}>
                    {c.status === 'active' ? 'Active' : 'Archived'}
                  </StatusBadge>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {canWrite ? (
                  <Button variant="outline" onClick={() => setEditing(true)}>
                    <Pencil aria-hidden /> Edit
                  </Button>
                ) : null}
                {canArchive ? (
                  c.status === 'active' ? (
                    <Button
                      variant="outline"
                      disabled={status.busy}
                      onClick={() =>
                        window.confirm(
                          'Archive this client? It disappears from the active list; its contracts, documents and history are kept.',
                        ) && setStatus('archived')
                      }
                    >
                      <Archive aria-hidden /> Archive
                    </Button>
                  ) : (
                    <Button
                      variant="outline"
                      disabled={status.busy}
                      onClick={() => setStatus('active')}
                    >
                      <RotateCcw aria-hidden /> Restore
                    </Button>
                  )
                ) : null}
              </div>
            </div>
            <FormError message={status.error} />
            <Tabs defaultValue="overview">
              <TabsList className="overflow-x-auto">
                <TabsTrigger value="overview">Overview</TabsTrigger>
                <TabsTrigger value="contacts">Contacts ({c.contacts.length})</TabsTrigger>
                <TabsTrigger value="contracts">Contracts ({c.contracts.length})</TabsTrigger>
                <TabsTrigger value="documents">Documents</TabsTrigger>
                {corp.can('audit.read') ? (
                  <TabsTrigger value="activity">Activity</TabsTrigger>
                ) : null}
              </TabsList>
              <TabsContent value="overview">
                <Overview c={c} />
              </TabsContent>
              <TabsContent value="contacts">
                <Contacts
                  clientId={clientId}
                  contacts={c.contacts}
                  canWrite={canWrite}
                  path={corp.path}
                  onChanged={api.reload}
                />
              </TabsContent>
              <TabsContent value="contracts">
                {c.contracts.length === 0 ? (
                  <EmptyState
                    title="No contracts with this client"
                    description="A contract records the rate and terms you work under. Time tracking and, later, invoicing start from a contract."
                    action={
                      corp.can('contract.write') ? (
                        <Button asChild>
                          <Link href={`/contracts?new=1&clientId=${clientId}`}>
                            <Plus aria-hidden /> New contract
                          </Link>
                        </Button>
                      ) : undefined
                    }
                  />
                ) : (
                  <div className="flex flex-col gap-3">
                    <Table label="Contracts with this client">
                      <TableHeader>
                        <TableRow>
                          <TableHead>Contract</TableHead>
                          <TableHead>Type</TableHead>
                          <TableHead numeric>Rate</TableHead>
                          <TableHead>Ends</TableHead>
                          <TableHead>Status</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {c.contracts.map((k) => {
                          const r = rateOf(k);
                          return (
                            <TableRow key={k.id}>
                              <TableCell>
                                <Link
                                  href={`/contracts/${k.id}`}
                                  className="font-medium underline-offset-4 hover:underline"
                                >
                                  {k.contractNumber} · {k.title}
                                </Link>
                              </TableCell>
                              <TableCell>{CONTRACT_TYPE_LABEL[k.contractType]}</TableCell>
                              <TableCell numeric>
                                {r ? (
                                  <>
                                    <Money value={r.v} />{' '}
                                    <span className="text-xs text-muted-foreground">{r.unit}</span>
                                  </>
                                ) : (
                                  '—'
                                )}
                              </TableCell>
                              <TableCell>{k.endDate ? formatDate(k.endDate) : '—'}</TableCell>
                              <TableCell>
                                <StatusBadge
                                  tone={
                                    k.status === 'active'
                                      ? 'positive'
                                      : k.status === 'cancelled'
                                        ? 'negative'
                                        : 'neutral'
                                  }
                                >
                                  {CONTRACT_STATUS_LABEL[k.status]}
                                </StatusBadge>
                              </TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                    {corp.can('contract.write') ? (
                      <div>
                        <Button asChild variant="outline" size="sm">
                          <Link href={`/contracts?new=1&clientId=${clientId}`}>
                            <Plus aria-hidden /> New contract
                          </Link>
                        </Button>
                      </div>
                    ) : null}
                  </div>
                )}
              </TabsContent>
              <TabsContent value="documents">
                <LinkedDocuments
                  basePath={corp.path(`/clients/${clientId}`)}
                  libraryPath={corp.path('/documents')}
                  canLink={corp.can('document.write')}
                />
              </TabsContent>
              {corp.can('audit.read') ? (
                <TabsContent value="activity">
                  <ActivityList path={corp.path(`/clients/${clientId}/activity`)} />
                </TabsContent>
              ) : null}
            </Tabs>
            <FormDialog open={editing} onOpenChange={setEditing} title="Edit client" wide>
              <ClientForm
                corporationPath={corp.path}
                initial={c}
                onCancel={() => setEditing(false)}
                onSaved={() => {
                  setEditing(false);
                  api.reload();
                }}
              />
            </FormDialog>
          </>
        ) : null}
      </LoadState>
    </div>
  );
}

function Overview({ c }: { c: ClientDetailData }) {
  const address = [
    c.billingAddressLine1,
    c.billingAddressLine2,
    [c.billingCity, c.billingRegion].filter(Boolean).join(', '),
    c.billingPostalCode,
    c.billingCountry,
  ].filter(Boolean);
  const rows: [string, React.ReactNode][] = [
    ['Email', c.email ?? '—'],
    ['Phone', c.phone ?? '—'],
    [
      'Website',
      c.website ? (
        <a
          key="w"
          href={c.website}
          target="_blank"
          rel="noopener noreferrer"
          className="underline underline-offset-4"
        >
          {c.website}
        </a>
      ) : (
        '—'
      ),
    ],
    ['Payment terms', `Net ${c.paymentTermsDays} days`],
    ['Currency', c.currency],
    ['Province for tax', c.provinceForTax ?? 'Not set'],
    ['Resident in Canada', c.isNonResident ? 'No' : 'Yes'],
    ['Tax identifier', c.taxIdentifier ?? '—'],
  ];
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>Details</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
            {rows.map(([k, v]) => (
              <React.Fragment key={k}>
                <dt className="text-muted-foreground">{k}</dt>
                <dd>{v}</dd>
              </React.Fragment>
            ))}
          </dl>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Billing address and notes</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 text-sm">
          <address className="not-italic">
            {address.length ? (
              address.map((l) => <div key={l}>{l}</div>)
            ) : (
              <span className="text-muted-foreground">No billing address recorded.</span>
            )}
          </address>
          {c.notes ? (
            <p className="whitespace-pre-wrap border-t border-border pt-3">{c.notes}</p>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}

function Contacts({
  clientId,
  contacts,
  canWrite,
  path,
  onChanged,
}: {
  clientId: string;
  contacts: Contact[];
  canWrite: boolean;
  path: (s: string) => string;
  onChanged: () => void;
}) {
  const [editing, setEditing] = React.useState<Contact | 'new' | null>(null);
  const action = useAction();

  async function makePrimary(id: string) {
    if (
      await action.run(() =>
        apiFetch('PATCH', path(`/clients/${clientId}/contacts/${id}`), { isPrimary: true }),
      )
    )
      onChanged();
  }
  async function remove(c: Contact) {
    if (!window.confirm(`Delete ${c.name}? This cannot be undone.`)) return;
    if (await action.run(() => apiFetch('DELETE', path(`/clients/${clientId}/contacts/${c.id}`))))
      onChanged();
  }
  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = formValues(e.currentTarget);
    const body = {
      name: v.name,
      email: v.email ?? '',
      phone: v.phone ?? '',
      position: v.position ?? '',
    };
    const ok = await action.run(() =>
      editing === 'new' || editing === null
        ? apiFetch('POST', path(`/clients/${clientId}/contacts`), body)
        : apiFetch('PATCH', path(`/clients/${clientId}/contacts/${editing.id}`), body),
    );
    if (ok) {
      setEditing(null);
      onChanged();
    }
  }
  const initial = editing && editing !== 'new' ? editing : undefined;

  return (
    <div className="flex flex-col gap-3">
      {canWrite ? (
        <div>
          <Button
            size="sm"
            onClick={() => {
              action.reset();
              setEditing('new');
            }}
          >
            <Plus aria-hidden /> Add contact
          </Button>
        </div>
      ) : null}
      <FormError message={action.error} />
      {contacts.length === 0 ? (
        <EmptyState
          title="No contacts yet"
          description="Add the people you deal with at this client. The first contact you add becomes the main contact."
        />
      ) : (
        <Table label="Contacts">
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Email</TableHead>
              <TableHead>Phone</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {contacts.map((c) => (
              <TableRow key={c.id}>
                <TableCell>
                  <div className="flex flex-wrap items-center gap-2 font-medium">
                    {c.name}
                    {c.isPrimary ? <StatusBadge tone="info">Main contact</StatusBadge> : null}
                  </div>
                  {c.position ? (
                    <div className="text-xs text-muted-foreground">{c.position}</div>
                  ) : null}
                </TableCell>
                <TableCell>{c.email ?? '—'}</TableCell>
                <TableCell>{c.phone ?? '—'}</TableCell>
                <TableCell className="text-right">
                  {canWrite ? (
                    <div className="flex flex-wrap justify-end gap-1.5">
                      {!c.isPrimary ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => makePrimary(c.id)}
                          disabled={action.busy}
                          aria-label={`Make main: ${c.name}`}
                        >
                          <Star aria-hidden /> Make main
                        </Button>
                      ) : null}
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          action.reset();
                          setEditing(c);
                        }}
                        aria-label={`Edit ${c.name}`}
                      >
                        <Pencil aria-hidden />
                      </Button>
                      <Button
                        size="sm"
                        variant="destructive"
                        onClick={() => remove(c)}
                        disabled={action.busy}
                        aria-label={`Delete ${c.name}`}
                      >
                        <Trash2 aria-hidden />
                      </Button>
                    </div>
                  ) : null}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      <FormDialog
        open={editing !== null}
        onOpenChange={(o) => !o && setEditing(null)}
        title={initial ? 'Edit contact' : 'Add contact'}
      >
        <form onSubmit={save} className="flex flex-col gap-4" noValidate>
          <TextField
            name="name"
            label="Name *"
            defaultValue={initial?.name}
            required
            error={action.fields.name}
            autoFocus
          />
          <TextField
            name="position"
            label="Position"
            defaultValue={initial?.position ?? ''}
            error={action.fields.position}
          />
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
          <FormError message={action.error} />
          <FormActions
            busy={action.busy}
            submitLabel={initial ? 'Save contact' : 'Add contact'}
            onCancel={() => setEditing(null)}
          />
        </form>
      </FormDialog>
    </div>
  );
}
