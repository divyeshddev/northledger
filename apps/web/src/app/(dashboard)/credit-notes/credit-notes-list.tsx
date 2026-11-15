'use client';

import * as React from 'react';
import Link from 'next/link';
import { FileMinus } from 'lucide-react';
import { LoadState, PageIntro } from '@/components/data/state';
import { RefundDialog, type RefundTarget } from '@/components/finance/refund-dialog';
import { Money } from '@/components/financial/money';
import { StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useApi } from '@/lib/use-api';
import { useCorporation } from '../use-corporation';

interface CreditNote {
  id: string;
  invoiceId: string;
  clientId: string;
  creditNoteNumber: string | null;
  status: string;
  issueDate: string;
  reason: string;
  total: string;
  unapplied: string;
}

export function CreditNotesList() {
  const corp = useCorporation();
  const api = useApi<{ items: CreditNote[] }>(corp ? corp.path('/credit-notes') : null);
  const clients = useApi<{ items: { id: string; name: string }[] }>(
    corp ? corp.path('/clients?limit=100') : null,
  );
  const [refunding, setRefunding] = React.useState<RefundTarget | null>(null);
  if (!corp) return null;
  const canVoid = corp.can('invoice.void');
  const name = (id: string) => clients.data?.items.find((c) => c.id === id)?.name ?? '';

  return (
    <div className="flex flex-col gap-6">
      <PageIntro
        title="Credit notes"
        lead="Credits issued against invoices. To issue one, open the invoice. A credit that was not used against an invoice is held as a customer credit and can be refunded."
      />
      <LoadState loading={api.loading} error={api.error} hasData={!!api.data} onRetry={api.reload}>
        {api.data && api.data.items.length === 0 ? (
          <EmptyState
            icon={<FileMinus aria-hidden />}
            title="No credit notes yet"
            description="Open an invoice and choose Credit note to issue one."
          />
        ) : api.data ? (
          <Table label="Credit notes">
            <TableHeader>
              <TableRow>
                <TableHead>Number</TableHead>
                <TableHead>Client</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Reason</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead className="text-right">Not applied</TableHead>
                <TableHead>Status</TableHead>
                {canVoid ? (
                  <TableHead className="text-right">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                ) : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {api.data.items.map((c) => (
                <TableRow key={c.id}>
                  <TableCell className="font-medium">
                    <Link
                      className="underline-offset-2 hover:underline"
                      href={`/invoices/${c.invoiceId}`}
                    >
                      {c.creditNoteNumber ?? 'Draft'}
                    </Link>
                  </TableCell>
                  <TableCell>{name(c.clientId)}</TableCell>
                  <TableCell className="num">{c.issueDate}</TableCell>
                  <TableCell>{c.reason}</TableCell>
                  <TableCell className="text-right">
                    <Money value={c.total} />
                  </TableCell>
                  <TableCell className="text-right">
                    <Money value={c.unapplied} />
                  </TableCell>
                  <TableCell>
                    {c.status === 'draft' ? (
                      <StatusBadge tone="neutral">Draft</StatusBadge>
                    ) : Number(c.unapplied) > 0 ? (
                      <StatusBadge tone="warning">Held as credit</StatusBadge>
                    ) : (
                      <StatusBadge tone="positive">Applied</StatusBadge>
                    )}
                  </TableCell>
                  {canVoid ? (
                    <TableCell className="text-right">
                      {c.status === 'issued' && Number(c.unapplied) > 0 ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            setRefunding({
                              kind: 'credit_note',
                              id: c.id,
                              unapplied: c.unapplied,
                              label: `Credit note ${c.creditNoteNumber ?? ''} for ${name(c.clientId)}`,
                            })
                          }
                        >
                          Refund
                        </Button>
                      ) : null}
                    </TableCell>
                  ) : null}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : null}
      </LoadState>
      <RefundDialog target={refunding} onClose={() => setRefunding(null)} onDone={api.reload} />
    </div>
  );
}
