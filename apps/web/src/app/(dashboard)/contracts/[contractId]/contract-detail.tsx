'use client';

import * as React from 'react';
import Link from 'next/link';
import { ArrowLeft, Pencil } from 'lucide-react';
import {
  BILLING_MODEL_LABEL,
  CONTRACT_STATUS_LABEL,
  CONTRACT_STATUSES,
  CONTRACT_TYPE_LABEL,
  billableSplit,
  canTransitionContract,
  isArchiveMove,
  renewalReminderDate,
  type ContractStatus,
  type TimeEntryLike,
} from '@northledger/domain/business';
import type { IsoDate } from '@northledger/domain/dates';
import { ActivityList } from '@/components/data/activity-list';
import { FormDialog } from '@/components/data/form-dialog';
import { FormError } from '@/components/data/forms';
import { LinkedDocuments } from '@/components/data/linked-documents';
import { LoadState } from '@/components/data/state';
import { Money } from '@/components/financial/money';
import { StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { inputClasses } from '@/components/ui/input';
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
import { formatDate, formatQuantity } from '@/lib/format';
import { useAction, useApi } from '@/lib/use-api';
import { cn } from '@/lib/utils';
import { useCorporation } from '../../use-corporation';
import { ContractForm, type ContractRecord } from '../contract-form';
import { rateOfContract, statusTone } from '../contracts-list';

type Detail = ContractRecord & {
  client: { id: string; name: string; companyName: string | null } | null;
};
interface TimeRow {
  id: string;
  entryDate: string;
  quantity: string;
  unit: 'hours' | 'days';
  description: string | null;
  isBillable: boolean;
  status: 'unbilled' | 'invoiced' | 'non_billable';
}

export function ContractDetail({ contractId }: { contractId: string }) {
  const corp = useCorporation();
  const api = useApi<Detail>(corp ? corp.path(`/contracts/${contractId}`) : null);
  const [editing, setEditing] = React.useState(false);
  const action = useAction();
  if (!corp) return null;
  const k = api.data;
  const canWrite = corp.can('contract.write');
  const canArchive = corp.can('record.archive');

  async function changeStatus(next: ContractStatus) {
    const ok = await action.run(() =>
      apiFetch('PATCH', corp!.path(`/contracts/${contractId}`), { status: next }),
    );
    if (ok) api.reload();
  }
  const moves = k
    ? CONTRACT_STATUSES.filter(
        (s) =>
          s !== k.status &&
          canTransitionContract(k.status, s) &&
          (canArchive || !isArchiveMove(k.status, s)),
      )
    : [];

  return (
    <div className="flex flex-col gap-6">
      <Link
        href="/contracts"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground underline-offset-4 hover:underline"
      >
        <ArrowLeft aria-hidden className="size-4" /> All contracts
      </Link>
      <LoadState
        loading={api.loading}
        error={api.error}
        hasData={!!k}
        onRetry={api.reload}
        rows={3}
      >
        {k ? (
          <>
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex min-w-0 flex-col gap-2">
                <h1 className="t-page-title">{k.title}</h1>
                <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                  <span>{k.contractNumber}</span>
                  {k.client ? (
                    <span>
                      ·{' '}
                      <Link
                        href={`/clients/${k.client.id}`}
                        className="underline underline-offset-4"
                      >
                        {k.client.name}
                      </Link>
                    </span>
                  ) : null}
                  <StatusBadge tone={statusTone(k.status)}>
                    {CONTRACT_STATUS_LABEL[k.status]}
                  </StatusBadge>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {canWrite && moves.length > 0 ? (
                  <select
                    aria-label="Change status"
                    className={cn(inputClasses, 'w-auto')}
                    value=""
                    disabled={action.busy}
                    onChange={(e) =>
                      e.target.value && changeStatus(e.target.value as ContractStatus)
                    }
                  >
                    <option value="">Change status…</option>
                    {moves.map((s) => (
                      <option key={s} value={s}>
                        {isArchiveMove(k.status, s)
                          ? s === 'archived'
                            ? 'Archive'
                            : `Restore as ${CONTRACT_STATUS_LABEL[s].toLowerCase()}`
                          : `Mark ${CONTRACT_STATUS_LABEL[s].toLowerCase()}`}
                      </option>
                    ))}
                  </select>
                ) : null}
                {canWrite ? (
                  <Button variant="outline" onClick={() => setEditing(true)}>
                    <Pencil aria-hidden /> Edit
                  </Button>
                ) : null}
              </div>
            </div>
            <FormError message={action.error} />
            <Tabs defaultValue="overview">
              <TabsList className="overflow-x-auto">
                <TabsTrigger value="overview">Overview</TabsTrigger>
                <TabsTrigger value="time">Time</TabsTrigger>
                <TabsTrigger value="documents">Documents</TabsTrigger>
                {corp.can('audit.read') ? (
                  <TabsTrigger value="activity">Activity</TabsTrigger>
                ) : null}
              </TabsList>
              <TabsContent value="overview">
                <Overview k={k} />
              </TabsContent>
              <TabsContent value="time">
                <TimeTab
                  contractId={contractId}
                  path={corp.path}
                  canWrite={corp.can('time.write')}
                />
              </TabsContent>
              <TabsContent value="documents">
                <LinkedDocuments
                  basePath={corp.path(`/contracts/${contractId}`)}
                  libraryPath={corp.path('/documents')}
                  canLink={corp.can('document.write')}
                />
              </TabsContent>
              {corp.can('audit.read') ? (
                <TabsContent value="activity">
                  <ActivityList path={corp.path(`/contracts/${contractId}/activity`)} />
                </TabsContent>
              ) : null}
            </Tabs>
            <FormDialog open={editing} onOpenChange={setEditing} title="Edit contract" wide>
              <ContractForm
                corporationPath={corp.path}
                initial={k}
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

function Overview({ k }: { k: Detail }) {
  const rate = rateOfContract(k);
  const reminder = renewalReminderDate(
    (k.endDate as IsoDate | null) ?? null,
    k.renewalReminderDays,
  );
  const rows: [string, React.ReactNode][] = [
    ['Type', CONTRACT_TYPE_LABEL[k.contractType]],
    ['Billed', BILLING_MODEL_LABEL[k.billingModel]],
    [
      'Rate',
      rate ? (
        <span key="r">
          <Money value={rate.v} />{' '}
          <span className="text-xs text-muted-foreground">{rate.unit}</span>
        </span>
      ) : (
        '—'
      ),
    ],
    ['Expected hours', k.expectedHours ?? '—'],
    ['Currency', k.currency],
    ['Billing frequency', k.billingFrequency?.replace('_', ' ') ?? '—'],
    [
      'Payment terms',
      k.paymentTermsDays !== null ? `Net ${k.paymentTermsDays} days` : "The client's terms",
    ],
  ];
  const dates: [string, React.ReactNode][] = [
    ['Starts', k.startDate ? formatDate(k.startDate) : '—'],
    ['Ends', k.endDate ? formatDate(k.endDate) : '—'],
    [
      'Renewal reminder',
      reminder
        ? `${formatDate(reminder)} (${k.renewalReminderDays} days before the end)`
        : 'Not set',
    ],
    [
      'Recurring',
      k.recurringCadence
        ? `${k.recurringCadence === 'custom' ? `Every ${k.recurringIntervalDays} days` : k.recurringCadence.replace('biweekly', 'every two weeks')}${k.recurringNextDate ? `, next ${formatDate(k.recurringNextDate)}` : ''}`
        : 'Does not repeat',
    ],
  ];
  const list = (items: [string, React.ReactNode][]) => (
    <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
      {items.map(([a, b]) => (
        <React.Fragment key={a}>
          <dt className="text-muted-foreground">{a}</dt>
          <dd>{b}</dd>
        </React.Fragment>
      ))}
    </dl>
  );
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>Terms</CardTitle>
        </CardHeader>
        <CardContent>{list(rows)}</CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Dates and schedule</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {list(dates)}
          {k.description ? (
            <p className="whitespace-pre-wrap border-t border-border pt-3 text-sm">
              {k.description}
            </p>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}

function TimeTab({
  contractId,
  path,
  canWrite,
}: {
  contractId: string;
  path: (s: string) => string;
  canWrite: boolean;
}) {
  const api = useApi<{ items: TimeRow[]; total: number }>(
    path(`/time-entries?contractId=${contractId}&limit=100`),
  );
  const items = api.data?.items ?? [];
  const like: TimeEntryLike[] = items.map((e) => ({
    id: e.id,
    contractId,
    date: e.entryDate,
    quantity: e.quantity,
    unit: e.unit,
    billable: e.isBillable,
  }));
  const split = billableSplit(like);
  return (
    <LoadState
      loading={api.loading}
      error={api.error}
      hasData={!!api.data}
      onRetry={api.reload}
      rows={3}
    >
      {items.length === 0 ? (
        <EmptyState
          title="No time recorded"
          description="Time entries for this contract appear here with billable and non-billable totals."
          action={
            canWrite ? (
              <Button asChild>
                <Link href="/time">Open the weekly timesheet</Link>
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap gap-6 text-sm" aria-label="Totals">
            <div>
              <div className="t-meta">Billable</div>
              <div className="num text-lg font-semibold">
                {split.billable.hours} h · {split.billable.days} d
              </div>
            </div>
            <div>
              <div className="t-meta">Non-billable</div>
              <div className="num text-lg font-semibold">
                {split.nonBillable.hours} h · {split.nonBillable.days} d
              </div>
            </div>
            {api.data && api.data.total > items.length ? (
              <p className="t-meta self-end">
                Totals cover the latest {items.length} of {api.data.total} entries.
              </p>
            ) : null}
          </div>
          <Table label="Time entries">
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead numeric>Quantity</TableHead>
                <TableHead>Description</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((e) => (
                <TableRow key={e.id}>
                  <TableCell className="whitespace-nowrap">{formatDate(e.entryDate)}</TableCell>
                  <TableCell numeric>{formatQuantity(e.quantity, e.unit)}</TableCell>
                  <TableCell>
                    {e.description ?? <span className="text-muted-foreground">—</span>}
                  </TableCell>
                  <TableCell>
                    <StatusBadge
                      tone={
                        e.status === 'unbilled'
                          ? 'info'
                          : e.status === 'invoiced'
                            ? 'positive'
                            : 'neutral'
                      }
                    >
                      {e.status === 'non_billable'
                        ? 'Non-billable'
                        : e.status === 'invoiced'
                          ? 'Invoiced'
                          : 'Unbilled'}
                    </StatusBadge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </LoadState>
  );
}
