'use client';

import * as React from 'react';
import Link from 'next/link';
import { Briefcase, Plus, Search } from 'lucide-react';
import { LoadState, PageIntro, Pager } from '@/components/data/state';
import { FormDialog } from '@/components/data/form-dialog';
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
import { useApi } from '@/lib/use-api';
import { useDebounced } from '@/lib/use-debounced';
import { cn } from '@/lib/utils';
import { useCorporation } from '../use-corporation';
import { ClientForm, type ClientRecord } from './client-form';

interface ClientRow extends ClientRecord {
  primaryContact: { name: string; email: string | null; phone: string | null } | null;
}
const LIMIT = 25;

export function ClientsList() {
  const corp = useCorporation();
  const [q, setQ] = React.useState('');
  const [status, setStatus] = React.useState<'active' | 'archived' | 'all'>('active');
  const [offset, setOffset] = React.useState(0);
  const [creating, setCreating] = React.useState(false);
  const term = useDebounced(q.trim(), 300);
  const query = new URLSearchParams({
    status,
    limit: String(LIMIT),
    offset: String(offset),
    ...(term ? { q: term } : {}),
  });
  const api = useApi<{ items: ClientRow[]; total: number }>(
    corp ? corp.path(`/clients?${query}`) : null,
  );
  if (!corp) return null;
  const canWrite = corp.can('client.write');
  const filtered = term !== '' || status !== 'active';

  return (
    <div className="flex flex-col gap-6">
      <PageIntro
        title="Clients"
        lead="The companies and people you work for. Open a client to see its contacts, contracts, documents and activity."
        actions={
          canWrite ? (
            <Button onClick={() => setCreating(true)}>
              <Plus aria-hidden /> New client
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
            aria-label="Search clients"
            placeholder="Search by name, company or email"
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
          <option value="active">Active clients</option>
          <option value="archived">Archived clients</option>
          <option value="all">All clients</option>
        </select>
      </div>
      <LoadState loading={api.loading} error={api.error} hasData={!!api.data} onRetry={api.reload}>
        {api.data && api.data.items.length === 0 ? (
          <EmptyState
            icon={<Briefcase aria-hidden />}
            title={filtered ? 'No clients match' : 'No clients yet'}
            description={
              filtered
                ? 'Try a different search or filter.'
                : 'Add the first company or person you work for. You can add contacts, contracts and documents once the client exists.'
            }
            action={
              canWrite && !filtered ? (
                <Button onClick={() => setCreating(true)}>
                  <Plus aria-hidden /> New client
                </Button>
              ) : undefined
            }
          />
        ) : api.data ? (
          <>
            <Table label="Clients">
              <TableHeader>
                <TableRow>
                  <TableHead>Client</TableHead>
                  <TableHead>Main contact</TableHead>
                  <TableHead>Terms</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {api.data.items.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell>
                      <Link
                        href={`/clients/${c.id}`}
                        className="font-medium underline-offset-4 hover:underline"
                      >
                        {c.name}
                      </Link>
                      {c.companyName ? (
                        <div className="text-xs text-muted-foreground">{c.companyName}</div>
                      ) : null}
                    </TableCell>
                    <TableCell>
                      {c.primaryContact ? (
                        <>
                          <div>{c.primaryContact.name}</div>
                          <div className="text-xs text-muted-foreground">
                            {c.primaryContact.email ?? c.primaryContact.phone ?? ''}
                          </div>
                        </>
                      ) : (
                        <span className="text-muted-foreground">{c.email ?? 'None'}</span>
                      )}
                    </TableCell>
                    <TableCell>
                      Net {c.paymentTermsDays} · {c.currency}
                    </TableCell>
                    <TableCell>
                      <StatusBadge tone={c.status === 'active' ? 'positive' : 'neutral'}>
                        {c.status === 'active' ? 'Active' : 'Archived'}
                      </StatusBadge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <Pager offset={offset} limit={LIMIT} total={api.data.total} onChange={setOffset} />
          </>
        ) : null}
      </LoadState>
      <FormDialog open={creating} onOpenChange={setCreating} title="New client" wide>
        <ClientForm
          corporationPath={corp.path}
          onCancel={() => setCreating(false)}
          onSaved={() => {
            setCreating(false);
            api.reload();
          }}
        />
      </FormDialog>
    </div>
  );
}
