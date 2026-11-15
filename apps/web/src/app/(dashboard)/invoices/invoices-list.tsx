'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Plus, ReceiptText } from 'lucide-react';
import { FormDialog } from '@/components/data/form-dialog';
import {
  FormActions,
  FormError,
  SelectField,
  TextField,
  formValues,
} from '@/components/data/forms';
import { LoadState, PageIntro } from '@/components/data/state';
import { InvoiceStatus, todayIn } from '@/components/finance/status';
import { Money } from '@/components/financial/money';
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
import { apiFetch } from '@/lib/api-fetch';
import { useAction, useApi } from '@/lib/use-api';
import { cn } from '@/lib/utils';
import { useCorporation } from '../use-corporation';

interface InvoiceRow {
  id: string;
  clientName: string;
  invoiceNumber: string | null;
  status: string;
  derivedStatus: string;
  issueDate: string;
  dueDate: string;
  total: string;
  balance: string;
}

export function InvoicesList() {
  const corp = useCorporation();
  const router = useRouter();
  const [status, setStatus] = React.useState('');
  const [creating, setCreating] = React.useState(false);
  const api = useApi<{ items: InvoiceRow[]; total: number }>(
    corp ? corp.path(`/invoices?limit=100${status ? `&status=${status}` : ''}`) : null,
  );
  const clients = useApi<{ items: { id: string; name: string }[] }>(
    corp && creating ? corp.path('/clients?status=active&limit=100') : null,
  );
  const action = useAction();
  const [notice, setNotice] = React.useState<string | null>(null);
  if (!corp) return null;
  const canWrite = corp.can('invoice.write');

  async function create(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = formValues(e.currentTarget);
    const res = await action.run(() =>
      apiFetch<{ id: string }>('POST', corp!.path('/invoices'), {
        clientId: v.clientId,
        issueDate: v.issueDate,
        lines: [],
      }),
    );
    if (res) router.push(`/invoices/${res.id}`);
  }

  return (
    <div className="flex flex-col gap-6">
      <PageIntro
        title="Invoices"
        lead="Draft, issue and track what clients owe. An issued invoice is never edited: a mistake is corrected with a credit note or by voiding it."
        actions={
          canWrite ? (
            <>
              <Button
                variant="outline"
                disabled={action.busy}
                onClick={async () => {
                  const r = await action.run(() =>
                    apiFetch<{ created: unknown[]; skipped: { reason: string }[] }>(
                      'POST',
                      corp!.path('/invoices/recurring'),
                      {},
                    ),
                  );
                  if (r) {
                    setNotice(
                      `${r.created.length} recurring draft(s) created${r.skipped.length ? `; ${r.skipped.length} skipped: ${r.skipped[0]!.reason}` : ''}.`,
                    );
                    api.reload();
                  }
                }}
              >
                Create recurring drafts
              </Button>
              <Button
                onClick={() => {
                  action.reset();
                  setCreating(true);
                }}
              >
                <Plus aria-hidden /> New invoice
              </Button>
            </>
          ) : null
        }
      />
      <select
        aria-label="Show"
        className={cn(inputClasses, 'w-auto self-start')}
        value={status}
        onChange={(e) => setStatus(e.target.value)}
      >
        <option value="">All invoices</option>
        <option value="draft">Drafts</option>
        <option value="issued">Issued</option>
        <option value="void">Void</option>
      </select>
      {notice ? (
        <p role="status" className="text-sm">
          {notice} Nothing is issued or sent automatically.
        </p>
      ) : null}
      <FormError message={creating ? null : action.error} />
      <LoadState loading={api.loading} error={api.error} hasData={!!api.data} onRetry={api.reload}>
        {api.data && api.data.items.length === 0 ? (
          <EmptyState
            icon={<ReceiptText aria-hidden />}
            title="No invoices yet"
            description="Create a draft, add your unbilled time or lines, and issue it. The number is assigned when you issue."
            action={
              canWrite ? (
                <Button onClick={() => setCreating(true)}>
                  <Plus aria-hidden /> New invoice
                </Button>
              ) : undefined
            }
          />
        ) : api.data ? (
          <Table label="Invoices">
            <TableHeader>
              <TableRow>
                <TableHead>Number</TableHead>
                <TableHead>Client</TableHead>
                <TableHead>Issued</TableHead>
                <TableHead>Due</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead className="text-right">Balance</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {api.data.items.map((i) => (
                <TableRow key={i.id}>
                  <TableCell className="font-medium">
                    <Link className="underline-offset-2 hover:underline" href={`/invoices/${i.id}`}>
                      {i.invoiceNumber ?? 'Draft'}
                    </Link>
                  </TableCell>
                  <TableCell>{i.clientName}</TableCell>
                  <TableCell className="num">{i.issueDate}</TableCell>
                  <TableCell className="num">{i.dueDate}</TableCell>
                  <TableCell className="text-right">
                    <Money value={i.total} />
                  </TableCell>
                  <TableCell className="text-right">
                    <Money value={i.balance} />
                  </TableCell>
                  <TableCell>
                    <InvoiceStatus status={i.derivedStatus} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : null}
      </LoadState>
      <FormDialog
        open={creating}
        onOpenChange={setCreating}
        title="New invoice"
        description="Choose the client. You add the lines on the next screen."
      >
        <form onSubmit={create} className="flex flex-col gap-4">
          <FormError message={action.error} />
          <SelectField
            name="clientId"
            label="Client *"
            required
            placeholder="Choose a client"
            options={(clients.data?.items ?? []).map((c) => ({ value: c.id, label: c.name }))}
          />
          <TextField
            name="issueDate"
            label="Invoice date *"
            type="date"
            required
            defaultValue={todayIn(corp.timezone)}
          />
          <FormActions
            busy={action.busy}
            submitLabel="Create draft"
            onCancel={() => setCreating(false)}
          />
        </form>
      </FormDialog>
    </div>
  );
}
