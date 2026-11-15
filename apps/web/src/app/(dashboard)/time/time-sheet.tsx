'use client';

import * as React from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, Clock, Pencil, Trash2 } from 'lucide-react';
import { addDays, isValidIsoDate, type IsoDate } from '@northledger/domain/dates';
import {
  billsFromTime,
  buildWeekGrid,
  overbookedDays,
  quantityProblem,
  timeUnitFor,
  totalsByUnit,
  weekStartFor,
  type BillingModel,
  type TimeEntryLike,
  type TimeUnit,
} from '@northledger/domain/business';
import { FormDialog } from '@/components/data/form-dialog';
import { CheckField, FormActions, FormError, TextField, formValues } from '@/components/data/forms';
import { LoadState, PageIntro } from '@/components/data/state';
import { Alert } from '@/components/ui/alert';
import { StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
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
import { apiFetch, ApiRequestError } from '@/lib/api-fetch';
import { formatDate, formatQuantity, todayIn } from '@/lib/format';
import { useAction, useApi } from '@/lib/use-api';
import { cn } from '@/lib/utils';
import { useCorporation } from '../use-corporation';

interface Entry {
  id: string;
  contractId: string;
  entryDate: string;
  quantity: string;
  unit: TimeUnit;
  description: string | null;
  isBillable: boolean;
  status: 'unbilled' | 'invoiced' | 'non_billable';
  contract: {
    id: string;
    contractNumber: string;
    title: string;
    billingModel: BillingModel;
  } | null;
}
interface ContractOption {
  id: string;
  contractNumber: string;
  title: string;
  billingModel: BillingModel;
  status: string;
  client: { name: string } | null;
}

const DAY = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** The weekly timesheet: one row per contract, one cell per day. Typing a number and leaving the cell saves it. */
export function TimeSheet() {
  const corp = useCorporation();
  const corpInfo = useApi<{ timezone: string }>(corp ? corp.path('') : null);
  const tz = corpInfo.data?.timezone ?? 'America/Toronto';
  const [weekStart, setWeekStart] = React.useState<IsoDate | null>(null);
  const [extraRows, setExtraRows] = React.useState<string[]>([]);
  const [drafts, setDrafts] = React.useState<Record<string, string>>({});
  const [saving, setSaving] = React.useState<string | null>(null);
  const [cellError, setCellError] = React.useState<string | null>(null);
  const [editing, setEditing] = React.useState<Entry | null>(null);
  const edit = useAction();

  const start = weekStart ?? (corpInfo.data ? weekStartFor(todayIn(tz) as IsoDate) : null);
  const end = start ? addDays(start, 6) : null;
  const week = useApi<{ items: Entry[]; total: number }>(
    corp && start && end ? corp.path(`/time-entries?from=${start}&to=${end}&limit=100`) : null,
  );
  const contracts = useApi<{ items: ContractOption[] }>(
    corp ? corp.path('/contracts?status=open&limit=100') : null,
  );
  if (!corp) return null;
  const canWrite = corp.can('time.write');

  const entries = week.data?.items ?? [];
  const like: TimeEntryLike[] = entries.map((e) => ({
    id: e.id,
    contractId: e.contractId,
    date: e.entryDate,
    quantity: e.quantity,
    unit: e.unit,
    billable: e.isBillable,
  }));
  const options = contracts.data?.items ?? [];
  const byId = new Map<string, { label: string; model: BillingModel | null }>();
  for (const c of options)
    byId.set(c.id, {
      label: `${c.contractNumber} · ${c.title}${c.client ? ` (${c.client.name})` : ''}`,
      model: c.billingModel,
    });
  for (const e of entries)
    if (e.contract && !byId.has(e.contractId))
      byId.set(e.contractId, {
        label: `${e.contract.contractNumber} · ${e.contract.title}`,
        model: e.contract.billingModel,
      });
  const defaultRows = options
    .filter((c) => c.status === 'active' && billsFromTime(c.billingModel))
    .map((c) => c.id);
  const rowIds = [...new Set([...defaultRows, ...extraRows])];
  const unitOf = (id: string): TimeUnit => timeUnitFor(byId.get(id)?.model ?? 'manual') ?? 'hours';
  const grid = start
    ? buildWeekGrid(
        like,
        start,
        rowIds.map((id) => ({ contractId: id, unit: unitOf(id) })),
      )
    : null;
  const over = overbookedDays(like);
  const weekTotal = grid?.weekTotals;

  async function commit(
    contractId: string,
    date: IsoDate,
    unit: TimeUnit,
    existingId: string | null,
    raw: string,
  ) {
    const key = `${contractId}|${date}|${unit}`;
    const text = raw.trim();
    setDrafts((d) => {
      const { [key]: _gone, ...rest } = d;
      void _gone;
      return rest;
    });
    const current = grid?.rows
      .find((r) => r.contractId === contractId && r.unit === unit)
      ?.cells.find((c) => c.date === date);
    const before = current && current.total !== '0.00' ? current.total : '';
    const num = text === '' ? '' : text.replace(/,/g, '.');
    if (num === before || (num !== '' && before !== '' && Number(num) === Number(before))) return;
    setCellError(null);
    if (num !== '' && Number(num) !== 0) {
      const problem = quantityProblem(num, unit);
      if (problem) {
        setCellError(`${formatDate(date)}: ${problem}`);
        return;
      }
    }
    setSaving(key);
    try {
      const model = byId.get(contractId)?.model ?? 'manual';
      if (num === '' || Number(num) === 0) {
        if (existingId) await apiFetch('DELETE', corp!.path(`/time-entries/${existingId}`));
      } else if (existingId) {
        await apiFetch('PATCH', corp!.path(`/time-entries/${existingId}`), { quantity: num });
      } else {
        await apiFetch('POST', corp!.path('/time-entries'), {
          contractId,
          date,
          quantity: num,
          unit,
          billable: billsFromTime(model),
          clientRequestId: crypto.randomUUID(),
        });
      }
      week.reload();
    } catch (e) {
      setCellError(e instanceof ApiRequestError ? e.message : 'Could not save that entry.');
    } finally {
      setSaving(null);
    }
  }

  async function saveEdit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editing) return;
    const v = formValues(e.currentTarget);
    const billable = new FormData(e.currentTarget).get('billable') === 'on';
    const ok = await edit.run(() =>
      apiFetch('PATCH', corp!.path(`/time-entries/${editing.id}`), {
        date: v.date,
        quantity: v.quantity,
        description: v.description ?? '',
        billable,
      }),
    );
    if (ok) {
      setEditing(null);
      week.reload();
    }
  }
  async function remove(entry: Entry) {
    if (
      !window.confirm(
        `Delete ${formatQuantity(entry.quantity, entry.unit)} on ${formatDate(entry.entryDate)}?`,
      )
    )
      return;
    try {
      await apiFetch('DELETE', corp!.path(`/time-entries/${entry.id}`));
      week.reload();
    } catch (err) {
      setCellError(err instanceof ApiRequestError ? err.message : 'Could not delete that entry.');
    }
  }

  const addable = options.filter((c) => !rowIds.includes(c.id));
  type GridRowT = NonNullable<typeof grid>['rows'][number];
  type GridCellT = GridRowT['cells'][number];
  const cellInput = (r: GridRowT, c: GridCellT) => {
    const key = `${r.contractId}|${c.date}|${r.unit}`;
    const shown = drafts[key] ?? (c.total === '0.00' ? '' : c.total);
    const multi = c.entryIds.length > 1;
    return (
      <input
        inputMode="decimal"
        aria-label={`${r.unit === 'days' ? 'Days' : 'Hours'} on ${formatDate(c.date)} for ${byId.get(r.contractId)?.label ?? 'contract'}`}
        className={cn(
          inputClasses,
          'num h-10 min-w-16 px-2 text-right',
          saving === key && 'opacity-60',
        )}
        value={shown}
        readOnly={!canWrite || multi}
        title={multi ? `${c.entryIds.length} entries: edit them in the list below` : undefined}
        aria-describedby={multi ? 'multi-note' : undefined}
        onChange={(e) => setDrafts((d) => ({ ...d, [key]: e.target.value }))}
        onBlur={(e) =>
          canWrite &&
          !multi &&
          drafts[key] !== undefined &&
          commit(r.contractId, c.date, r.unit, c.editableEntryId, e.target.value)
        }
        onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget as HTMLInputElement).blur()}
      />
    );
  };
  return (
    <div className="flex flex-col gap-6">
      <PageIntro
        title="Time"
        lead="Record the time you work, by contract and day. Billable time will feed your invoices; nothing here creates an invoice."
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          aria-label="Previous week"
          disabled={!start}
          onClick={() => start && setWeekStart(addDays(start, -7))}
        >
          <ChevronLeft aria-hidden />
        </Button>
        <h2 className="t-section min-w-48 text-center" aria-live="polite">
          {start && end ? `${formatDate(start)} – ${formatDate(end)}` : 'Loading…'}
        </h2>
        <Button
          variant="outline"
          size="sm"
          aria-label="Next week"
          disabled={!start}
          onClick={() => start && setWeekStart(addDays(start, 7))}
        >
          <ChevronRight aria-hidden />
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setWeekStart(weekStartFor(todayIn(tz) as IsoDate))}
        >
          This week
        </Button>
        <label className="ml-auto flex items-center gap-2 text-sm">
          <span className="sr-only sm:not-sr-only">Jump to</span>
          <input
            type="date"
            aria-label="Jump to a date"
            className={cn(inputClasses, 'h-9 w-auto')}
            onChange={(e) =>
              isValidIsoDate(e.target.value) && setWeekStart(weekStartFor(e.target.value))
            }
          />
        </label>
      </div>
      {!canWrite ? (
        <Alert tone="info" role="status">
          You can view time but not change it. Owners, Admins and Bookkeepers record time.
        </Alert>
      ) : null}
      {over.length > 0 ? (
        <Alert tone="warning" role="status">
          More than 24 hours are recorded on {over.map(formatDate).join(', ')}. Check those entries.
        </Alert>
      ) : null}
      {cellError ? (
        <Alert tone="negative" role="alert">
          {cellError}
        </Alert>
      ) : null}
      <LoadState
        loading={week.loading || contracts.loading || !start}
        error={week.error ?? contracts.error}
        hasData={!!week.data && !!contracts.data && !!grid}
        onRetry={() => {
          week.reload();
          contracts.reload();
        }}
        rows={5}
      >
        {grid && grid.rows.length === 0 ? (
          <EmptyState
            icon={<Clock aria-hidden />}
            title="No contract to record time against"
            description="Time is recorded against a contract. Mark a contract active, or add a row for any open contract below."
            action={
              corp.can('contract.write') ? (
                <Button asChild>
                  <Link href="/contracts">Go to contracts</Link>
                </Button>
              ) : undefined
            }
          />
        ) : grid ? (
          <div className="flex flex-col gap-4">
            <div className="hidden sm:block">
              <Table label="Weekly timesheet">
                <TableHeader>
                  <TableRow>
                    <TableHead>Contract</TableHead>
                    {grid.dates.map((d, i) => (
                      <TableHead key={d} numeric className="min-w-20">
                        <span aria-hidden>{DAY[i]}</span>
                        <span className="sr-only">{formatDate(d)}</span>
                        <div className="t-meta font-normal">{d.slice(8)}</div>
                      </TableHead>
                    ))}
                    <TableHead numeric>Total</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {grid.rows.map((r) => (
                    <TableRow key={`${r.contractId}|${r.unit}`}>
                      <TableCell className="min-w-56 text-sm">
                        <div className="font-medium">
                          {byId.get(r.contractId)?.label ?? 'Contract'}
                        </div>
                        <div className="t-meta">
                          {r.unit === 'days' ? 'Days' : 'Hours'}
                          {billsFromTime(byId.get(r.contractId)?.model ?? 'manual')
                            ? ''
                            : ' · not billed from time'}
                        </div>
                      </TableCell>
                      {r.cells.map((c) => {
                        return (
                          <TableCell key={c.date} numeric className="p-1">
                            {cellInput(r, c)}
                          </TableCell>
                        );
                      })}
                      <TableCell numeric className="font-medium">
                        {r.rowTotal}
                      </TableCell>
                    </TableRow>
                  ))}
                  <TableRow>
                    <TableCell className="text-sm font-medium">Day total (hours)</TableCell>
                    {grid.dayTotals.map((t, i) => (
                      <TableCell key={i} numeric className="text-sm">
                        {t.hours}
                      </TableCell>
                    ))}
                    <TableCell numeric className="font-medium">
                      {weekTotal?.hours}
                    </TableCell>
                  </TableRow>
                  {Number(weekTotal?.days ?? 0) > 0 ? (
                    <TableRow>
                      <TableCell className="text-sm font-medium">Day total (days)</TableCell>
                      {grid.dayTotals.map((t, i) => (
                        <TableCell key={i} numeric className="text-sm">
                          {t.days}
                        </TableCell>
                      ))}
                      <TableCell numeric className="font-medium">
                        {weekTotal?.days}
                      </TableCell>
                    </TableRow>
                  ) : null}
                </TableBody>
              </Table>
            </div>
            <div className="flex flex-col gap-3 sm:hidden">
              {grid.dates.map((d, i) => (
                <section
                  key={d}
                  aria-label={`Time on ${formatDate(d)}`}
                  className="rounded-md border border-border bg-card p-3"
                >
                  <h3 className="flex items-baseline justify-between text-sm font-semibold">
                    <span>
                      {DAY[i]} {formatDate(d)}
                    </span>
                    <span className="num font-normal text-muted-foreground">
                      {grid.dayTotals[i]?.hours} h
                    </span>
                  </h3>
                  {grid.rows.map((r) => {
                    const c = r.cells[i]!;
                    return (
                      <div
                        key={`${r.contractId}|${r.unit}`}
                        className="flex items-center justify-between gap-3 pt-2"
                      >
                        <span className="min-w-0 flex-1 text-sm">
                          {byId.get(r.contractId)?.label ?? 'Contract'}
                          <span className="t-meta block">
                            {r.unit === 'days' ? 'Days' : 'Hours'}
                          </span>
                        </span>
                        <span className="w-24 shrink-0">{cellInput(r, c)}</span>
                      </div>
                    );
                  })}
                </section>
              ))}
            </div>
            <p id="multi-note" className="t-meta">
              A cell with several entries shows their total and is edited in the list below. Press
              Enter or leave a cell to save it; clear it to remove the entry.
            </p>
            {canWrite && addable.length > 0 ? (
              <div className="flex max-w-lg flex-col gap-1.5">
                <label htmlFor="add-row" className="text-sm font-medium">
                  Add a contract to this timesheet
                </label>
                <select
                  id="add-row"
                  className={cn(inputClasses)}
                  value=""
                  onChange={(e) => e.target.value && setExtraRows((x) => [...x, e.target.value])}
                >
                  <option value="">Choose a contract…</option>
                  {addable.map((c) => (
                    <option key={c.id} value={c.id}>
                      {byId.get(c.id)?.label}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
            <h2 className="t-section pt-2">Entries this week</h2>
            {entries.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nothing recorded this week yet.</p>
            ) : (
              <Table label="Entries this week">
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Contract</TableHead>
                    <TableHead numeric>Quantity</TableHead>
                    <TableHead>Description</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {entries.map((e) => (
                    <TableRow key={e.id}>
                      <TableCell className="whitespace-nowrap">{formatDate(e.entryDate)}</TableCell>
                      <TableCell>{byId.get(e.contractId)?.label ?? 'Contract'}</TableCell>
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
                      <TableCell className="text-right">
                        {canWrite && e.status !== 'invoiced' ? (
                          <div className="flex justify-end gap-1.5">
                            <Button
                              size="sm"
                              variant="outline"
                              aria-label={`Edit entry of ${formatDate(e.entryDate)}`}
                              onClick={() => {
                                edit.reset();
                                setEditing(e);
                              }}
                            >
                              <Pencil aria-hidden />
                            </Button>
                            <Button
                              size="sm"
                              variant="destructive"
                              aria-label={`Delete entry of ${formatDate(e.entryDate)}`}
                              onClick={() => remove(e)}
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
            <p className="t-meta">
              Totals this week: {totalsByUnit(like).hours} hours, {totalsByUnit(like).days} days.
            </p>
          </div>
        ) : null}
      </LoadState>
      <FormDialog
        open={editing !== null}
        onOpenChange={(o) => !o && setEditing(null)}
        title="Edit time entry"
      >
        {editing ? (
          <form onSubmit={saveEdit} className="flex flex-col gap-4" noValidate>
            <TextField
              name="date"
              label="Date *"
              type="date"
              defaultValue={editing.entryDate}
              error={edit.fields.date}
            />
            <TextField
              name="quantity"
              label={`Quantity (${editing.unit}) *`}
              inputMode="decimal"
              defaultValue={editing.quantity}
              error={edit.fields.quantity}
            />
            <TextField
              name="description"
              label="Description"
              defaultValue={editing.description ?? ''}
              maxLength={1000}
              error={edit.fields.description}
            />
            {billsFromTime(byId.get(editing.contractId)?.model ?? 'manual') ? (
              <CheckField name="billable" label="Billable" defaultChecked={editing.isBillable} />
            ) : (
              <p className="t-meta">
                Time on this contract is not billed from time entries, so it is non-billable.
              </p>
            )}
            <FormError message={edit.error} />
            <FormActions
              busy={edit.busy}
              submitLabel="Save entry"
              onCancel={() => setEditing(null)}
            />
          </form>
        ) : null}
      </FormDialog>
    </div>
  );
}
