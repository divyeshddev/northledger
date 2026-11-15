'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { FileText, Plus, Search } from 'lucide-react';
import {
  CONTRACT_STATUSES,
  CONTRACT_STATUS_LABEL,
  CONTRACT_TYPE_LABEL,
  type ContractStatus,
  type ContractType,
} from '@northledger/domain/business';
import { FormDialog } from '@/components/data/form-dialog';
import { LoadState, PageIntro, Pager } from '@/components/data/state';
import { Money } from '@/components/financial/money';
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
import { formatDate } from '@/lib/format';
import { useApi } from '@/lib/use-api';
import { useDebounced } from '@/lib/use-debounced';
import { cn } from '@/lib/utils';
import { useCorporation } from '../use-corporation';
import { ContractForm } from './contract-form';

export interface ContractListRow {
  id: string;
  contractNumber: string;
  title: string;
  contractType: ContractType;
  status: ContractStatus;
  hourlyRate: string | null;
  dailyRate: string | null;
  fixedAmount: string | null;
  monthlyRetainer: string | null;
  startDate: string | null;
  endDate: string | null;
  client: { id: string; name: string } | null;
}
export const rateOfContract = (
  c: Pick<ContractListRow, 'hourlyRate' | 'dailyRate' | 'fixedAmount' | 'monthlyRetainer'>,
) =>
  c.hourlyRate
    ? { v: c.hourlyRate, unit: '/ hour' }
    : c.dailyRate
      ? { v: c.dailyRate, unit: '/ day' }
      : c.monthlyRetainer
        ? { v: c.monthlyRetainer, unit: '/ month' }
        : c.fixedAmount
          ? { v: c.fixedAmount, unit: 'fixed' }
          : null;

export const statusTone = (s: ContractStatus) =>
  s === 'active'
    ? 'positive'
    : s === 'cancelled'
      ? 'negative'
      : s === 'on_hold'
        ? 'warning'
        : 'neutral';
const LIMIT = 25;

export function ContractsList() {
  const corp = useCorporation();
  const router = useRouter();
  const search = useSearchParams();
  const [q, setQ] = React.useState('');
  const [status, setStatus] = React.useState('open');
  const [clientId, setClientId] = React.useState(search.get('clientId') ?? '');
  const [offset, setOffset] = React.useState(0);
  const [creating, setCreating] = React.useState(search.get('new') === '1');
  const term = useDebounced(q.trim(), 300);
  const query = new URLSearchParams({
    status,
    limit: String(LIMIT),
    offset: String(offset),
    ...(term ? { q: term } : {}),
    ...(clientId ? { clientId } : {}),
  });
  const api = useApi<{ items: ContractListRow[]; total: number }>(
    corp ? corp.path(`/contracts?${query}`) : null,
  );
  const clients = useApi<{ items: { id: string; name: string }[] }>(
    corp ? corp.path('/clients?limit=100&status=all') : null,
  );
  if (!corp) return null;
  const canWrite = corp.can('contract.write');
  const filtered = term !== '' || status !== 'open' || clientId !== '';

  return (
    <div className="flex flex-col gap-6">
      <PageIntro
        title="Contracts"
        lead="The terms you work under: type, rate, dates and recurring schedule. Time tracking and, later, invoices start from a contract."
        actions={
          canWrite ? (
            <Button onClick={() => setCreating(true)}>
              <Plus aria-hidden /> New contract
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
            aria-label="Search contracts"
            placeholder="Search by title or number"
            className="pl-9"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setOffset(0);
            }}
          />
        </div>
        <select
          aria-label="Status"
          className={cn(inputClasses, 'w-auto')}
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setOffset(0);
          }}
        >
          <option value="open">Open (draft, active, on hold)</option>
          <option value="all">All contracts</option>
          {CONTRACT_STATUSES.map((s) => (
            <option key={s} value={s}>
              {CONTRACT_STATUS_LABEL[s]}
            </option>
          ))}
        </select>
        <select
          aria-label="Client"
          className={cn(inputClasses, 'w-auto')}
          value={clientId}
          onChange={(e) => {
            setClientId(e.target.value);
            setOffset(0);
          }}
        >
          <option value="">All clients</option>
          {(clients.data?.items ?? []).map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>
      <LoadState loading={api.loading} error={api.error} hasData={!!api.data} onRetry={api.reload}>
        {api.data && api.data.items.length === 0 ? (
          <EmptyState
            icon={<FileText aria-hidden />}
            title={filtered ? 'No contracts match' : 'No contracts yet'}
            description={
              filtered
                ? 'Try a different search or filter.'
                : 'A contract records who you work for and on what terms. Add a client first if you have not already.'
            }
            action={
              canWrite && !filtered ? (
                <Button onClick={() => setCreating(true)}>
                  <Plus aria-hidden /> New contract
                </Button>
              ) : undefined
            }
          />
        ) : api.data ? (
          <>
            <Table label="Contracts">
              <TableHeader>
                <TableRow>
                  <TableHead>Contract</TableHead>
                  <TableHead>Client</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead numeric>Rate</TableHead>
                  <TableHead>Dates</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {api.data.items.map((k) => {
                  const r = rateOfContract(k);
                  return (
                    <TableRow key={k.id}>
                      <TableCell>
                        <Link
                          href={`/contracts/${k.id}`}
                          className="font-medium underline-offset-4 hover:underline"
                        >
                          {k.title}
                        </Link>
                        <div className="text-xs text-muted-foreground">{k.contractNumber}</div>
                      </TableCell>
                      <TableCell>
                        {k.client ? (
                          <Link
                            href={`/clients/${k.client.id}`}
                            className="underline-offset-4 hover:underline"
                          >
                            {k.client.name}
                          </Link>
                        ) : (
                          '—'
                        )}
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
                      <TableCell className="whitespace-nowrap text-sm">
                        {k.startDate ? formatDate(k.startDate) : '—'}
                        {k.endDate ? ` → ${formatDate(k.endDate)}` : ''}
                      </TableCell>
                      <TableCell>
                        <StatusBadge tone={statusTone(k.status)}>
                          {CONTRACT_STATUS_LABEL[k.status]}
                        </StatusBadge>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
            <Pager offset={offset} limit={LIMIT} total={api.data.total} onChange={setOffset} />
          </>
        ) : null}
      </LoadState>
      <FormDialog
        open={creating}
        onOpenChange={(o) => {
          setCreating(o);
          if (!o && search.get('new')) router.replace('/contracts');
        }}
        title="New contract"
        wide
      >
        <ContractForm
          corporationPath={corp.path}
          defaultClientId={search.get('clientId') ?? undefined}
          onCancel={() => setCreating(false)}
          onSaved={(k) => router.push(`/contracts/${k.id}`)}
        />
      </FormDialog>
    </div>
  );
}
