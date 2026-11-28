'use client';

import * as React from 'react';
import { CalendarCheck, Check, Pencil, Plus, RotateCcw, X } from 'lucide-react';
import { TASK_PRIORITIES, TASK_TYPES } from '@northledger/validation';
import { FormDialog } from '@/components/data/form-dialog';
import {
  AreaField,
  FormActions,
  FormError,
  SelectField,
  TextField,
  blankToNull,
  formValues,
  toInt,
} from '@/components/data/forms';
import { LoadState, PageIntro } from '@/components/data/state';
import { StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { inputClasses } from '@/components/ui/input';
import { apiFetch } from '@/lib/api-fetch';
import { todayIn } from '@/lib/format';
import { useAction, useApi } from '@/lib/use-api';
import { cn } from '@/lib/utils';
import { useAppContext } from '../app-context';
import { useCorporation } from '../use-corporation';
import { groupAgenda } from './agenda';

interface Task {
  id: string;
  title: string;
  description: string | null;
  taskType: (typeof TASK_TYPES)[number];
  assignedTo: string | null;
  dueDate: string | null;
  priority: (typeof TASK_PRIORITIES)[number];
  status: 'open' | 'in_progress' | 'done' | 'cancelled';
  clientId: string | null;
  contractId: string | null;
  remindDaysBefore: number | null;
}
interface Named {
  id: string;
  name?: string;
  title?: string;
}

const TYPE_LABELS: Record<(typeof TASK_TYPES)[number], string> = {
  general: 'General',
  invoice_follow_up: 'Invoice follow-up',
  contract_renewal: 'Contract renewal',
  client_meeting: 'Client meeting',
  gst_hst_deadline: 'GST/HST deadline',
  payroll_remittance: 'Payroll remittance',
  corporate_filing: 'Corporate filing',
  insurance_renewal: 'Insurance renewal',
  accountant_meeting: 'Accountant meeting',
  document_request: 'Document request',
};
const PRIORITY_LABELS = { low: 'Low', normal: 'Normal', high: 'High' } as const;
const STATUS_LABELS = {
  open: 'Open',
  in_progress: 'In progress',
  done: 'Done',
  cancelled: 'Cancelled',
} as const;

export function TasksList() {
  const corp = useCorporation();
  const { me } = useAppContext();
  const [show, setShow] = React.useState<'active' | 'done' | 'cancelled' | 'all'>('active');
  const [mine, setMine] = React.useState(false);
  const [editing, setEditing] = React.useState<Task | 'new' | null>(null);
  const query = new URLSearchParams({ status: show, limit: '100' });
  if (mine) query.set('assignedTo', me.user.id);
  const api = useApi<{ items: Task[]; total: number }>(corp ? corp.path(`/tasks?${query}`) : null);
  const clients = useApi<{ items: Named[] }>(corp ? corp.path('/clients?limit=100') : null);
  const contracts = useApi<{ items: Named[] }>(corp ? corp.path('/contracts?limit=100') : null);
  const action = useAction();
  if (!corp) return null;
  const canWrite = corp.can('task.write');
  const today = todayIn(corp.timezone ?? 'America/Toronto');
  const initial = editing && editing !== 'new' ? editing : undefined;
  const clientName = (id: string | null) =>
    clients.data?.items.find((c) => c.id === id)?.name ?? null;
  const contractName = (id: string | null) =>
    contracts.data?.items.find((c) => c.id === id)?.title ?? null;

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = formValues(e.currentTarget);
    const body = {
      title: v.title,
      description: v.description ?? '',
      taskType: v.taskType,
      priority: v.priority,
      dueDate: v.dueDate ?? '',
      assignedTo: v.assignee === 'me' ? me.user.id : null,
      clientId: blankToNull(v.clientId),
      contractId: blankToNull(v.contractId),
      remindDaysBefore: toInt(v.remindDaysBefore),
    };
    const ok = await action.run(() =>
      initial
        ? apiFetch('PATCH', corp!.path(`/tasks/${initial.id}`), body)
        : apiFetch('POST', corp!.path('/tasks'), body),
    );
    if (ok) {
      setEditing(null);
      api.reload();
    }
  }
  async function setStatus(t: Task, status: Task['status']) {
    if (await action.run(() => apiFetch('PATCH', corp!.path(`/tasks/${t.id}`), { status })))
      api.reload();
  }

  const groups = api.data ? groupAgenda(api.data.items, today) : [];

  return (
    <div className="flex flex-col gap-6">
      <PageIntro
        title="Tasks"
        lead="Follow-ups, renewals, filing deadlines and meetings, in one agenda by due date. Reminders appear as notifications."
        actions={
          canWrite ? (
            <Button
              onClick={() => {
                action.reset();
                setEditing('new');
              }}
            >
              <Plus aria-hidden /> New task
            </Button>
          ) : null
        }
      />
      <div className="flex flex-wrap items-center gap-3">
        <select
          aria-label="Show"
          className={cn(inputClasses, 'w-auto')}
          value={show}
          onChange={(e) => setShow(e.target.value as typeof show)}
        >
          <option value="active">Open and in progress</option>
          <option value="done">Done</option>
          <option value="cancelled">Cancelled</option>
          <option value="all">All tasks</option>
        </select>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} />
          Assigned to me
        </label>
      </div>
      <FormError message={editing === null ? action.error : null} />
      <LoadState loading={api.loading} error={api.error} hasData={!!api.data} onRetry={api.reload}>
        {api.data && api.data.items.length === 0 ? (
          <EmptyState
            icon={<CalendarCheck aria-hidden />}
            title="No tasks"
            description="Add a task for anything you need to follow up on, such as an overdue invoice, a contract renewal or a filing deadline."
            action={
              canWrite ? (
                <Button onClick={() => setEditing('new')}>
                  <Plus aria-hidden /> New task
                </Button>
              ) : undefined
            }
          />
        ) : (
          groups.map((g) => (
            <section
              key={g.key}
              aria-labelledby={`agenda-${g.key}`}
              className="flex flex-col gap-2"
            >
              <h2 id={`agenda-${g.key}`} className="text-sm font-semibold">
                {g.label}{' '}
                <span className="font-normal text-muted-foreground">({g.tasks.length})</span>
              </h2>
              <ul className="flex flex-col divide-y rounded-lg border">
                {g.tasks.map((t) => (
                  <li key={t.id} className="flex flex-wrap items-center gap-3 p-3">
                    <div className="min-w-48 flex-1">
                      <p
                        className={cn(
                          'font-medium',
                          (t.status === 'done' || t.status === 'cancelled') &&
                            'text-muted-foreground line-through',
                        )}
                      >
                        {t.title}
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {TYPE_LABELS[t.taskType]}
                        {t.dueDate ? ` · due ${t.dueDate}` : ''}
                        {clientName(t.clientId) ? ` · ${clientName(t.clientId)}` : ''}
                        {contractName(t.contractId) ? ` · ${contractName(t.contractId)}` : ''}
                        {t.assignedTo === me.user.id ? ' · assigned to you' : ''}
                      </p>
                    </div>
                    <StatusBadge
                      tone={
                        t.status === 'done'
                          ? 'positive'
                          : t.priority === 'high'
                            ? 'warning'
                            : 'neutral'
                      }
                    >
                      {t.status === 'open' || t.status === 'in_progress'
                        ? `${PRIORITY_LABELS[t.priority]} priority`
                        : STATUS_LABELS[t.status]}
                    </StatusBadge>
                    {canWrite ? (
                      <div className="flex gap-1.5">
                        {t.status === 'open' || t.status === 'in_progress' ? (
                          <>
                            <Button
                              size="sm"
                              variant="outline"
                              aria-label={`Mark ${t.title} done`}
                              disabled={action.busy}
                              onClick={() => setStatus(t, 'done')}
                            >
                              <Check aria-hidden />
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              aria-label={`Edit ${t.title}`}
                              onClick={() => {
                                action.reset();
                                setEditing(t);
                              }}
                            >
                              <Pencil aria-hidden />
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              aria-label={`Cancel ${t.title}`}
                              disabled={action.busy}
                              onClick={() => setStatus(t, 'cancelled')}
                            >
                              <X aria-hidden />
                            </Button>
                          </>
                        ) : (
                          <Button
                            size="sm"
                            variant="outline"
                            aria-label={`Reopen ${t.title}`}
                            disabled={action.busy}
                            onClick={() => setStatus(t, 'open')}
                          >
                            <RotateCcw aria-hidden />
                          </Button>
                        )}
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}
      </LoadState>
      <FormDialog
        open={editing !== null}
        onOpenChange={(o) => !o && setEditing(null)}
        title={initial ? 'Edit task' : 'New task'}
      >
        <form onSubmit={save} className="flex flex-col gap-4" noValidate>
          <TextField
            name="title"
            label="Title *"
            defaultValue={initial?.title}
            required
            maxLength={200}
            error={action.fields.title}
            autoFocus
          />
          <AreaField
            name="description"
            label="Description"
            defaultValue={initial?.description ?? ''}
            maxLength={4000}
            error={action.fields.description}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField
              name="taskType"
              label="Type"
              defaultValue={initial?.taskType ?? 'general'}
              options={TASK_TYPES.map((v) => ({ value: v, label: TYPE_LABELS[v] }))}
              error={action.fields.taskType}
            />
            <SelectField
              name="priority"
              label="Priority"
              defaultValue={initial?.priority ?? 'normal'}
              options={TASK_PRIORITIES.map((v) => ({ value: v, label: PRIORITY_LABELS[v] }))}
              error={action.fields.priority}
            />
            <TextField
              name="dueDate"
              label="Due date"
              type="date"
              defaultValue={initial?.dueDate ?? ''}
              error={action.fields.dueDate}
            />
            <TextField
              name="remindDaysBefore"
              label="Remind me (days before)"
              type="number"
              min={0}
              max={365}
              hint="Needs a due date. 0 reminds you on the day."
              defaultValue={initial?.remindDaysBefore ?? ''}
              error={action.fields.remindDaysBefore}
            />
            <SelectField
              name="assignee"
              label="Assigned to"
              defaultValue={initial?.assignedTo === me.user.id ? 'me' : ''}
              options={[{ value: 'me', label: 'Me' }]}
              placeholder="Unassigned"
            />
            <SelectField
              name="clientId"
              label="Client"
              defaultValue={initial?.clientId ?? ''}
              placeholder="None"
              options={(clients.data?.items ?? []).map((c) => ({
                value: c.id,
                label: c.name ?? c.id,
              }))}
              error={action.fields.clientId}
            />
            <SelectField
              name="contractId"
              label="Contract"
              defaultValue={initial?.contractId ?? ''}
              placeholder="None"
              options={(contracts.data?.items ?? []).map((c) => ({
                value: c.id,
                label: c.title ?? c.id,
              }))}
              error={action.fields.contractId}
            />
          </div>
          <FormError message={action.error} />
          <FormActions
            busy={action.busy}
            submitLabel={initial ? 'Save task' : 'Create task'}
            onCancel={() => setEditing(null)}
          />
        </form>
      </FormDialog>
    </div>
  );
}
