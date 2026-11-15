'use client';

import * as React from 'react';
import { HandCoins } from 'lucide-react';
import { FormDialog } from '@/components/data/form-dialog';
import {
  FormActions,
  FormError,
  SelectField,
  TextField,
  formValues,
} from '@/components/data/forms';
import { LoadState, PageIntro } from '@/components/data/state';
import { newId, todayIn } from '@/components/finance/status';
import { Money } from '@/components/financial/money';
import { Alert } from '@/components/ui/alert';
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

interface Statement {
  items: {
    entryId: string;
    entryDate: string;
    description: string | null;
    memo: string | null;
    sourceType: string;
    debit: string;
    credit: string;
    balanceOwedToShareholder: string;
  }[];
  closingBalance: string;
  shareholderOwesCorporation: boolean;
  advisory: string | null;
}
const ACTIONS = {
  personal_spend: {
    label: 'This was personal',
    lead: 'Corporate money was used for something personal. It is not a business expense: it is recorded against the shareholder loan.',
  },
  took_out: {
    label: 'I took money out',
    lead: 'Money moved from the corporation to the shareholder as a loan. Salary and dividends are recorded in their own modules, never here.',
  },
  put_in: {
    label: 'I put money in',
    lead: 'The shareholder lent or contributed money to the corporation.',
  },
} as const;

export function ShareholderLoan() {
  const corp = useCorporation();
  const holders = useApi<{ items: { id: string; name: string; status: string }[] }>(
    corp ? corp.path('/shareholders') : null,
  );
  const banks = useApi<{ items: { id: string; name: string; status: string }[] }>(
    corp ? corp.path('/bank-accounts') : null,
  );
  const [holder, setHolder] = React.useState('');
  const [dialog, setDialog] = React.useState<keyof typeof ACTIONS | null>(null);
  const selected = holder || holders.data?.items.find((h) => h.status === 'active')?.id || '';
  const stmt = useApi<Statement>(
    corp && selected ? corp.path(`/shareholder-loan?shareholderId=${selected}`) : null,
  );
  const action = useAction();
  if (!corp) return null;
  const canWrite = corp.can('shareholder_loan.write');

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = formValues(e.currentTarget);
    const ok = await action.run(() =>
      apiFetch('POST', corp!.path('/shareholder-loan'), {
        shareholderId: selected,
        action: dialog,
        transactionDate: v.transactionDate,
        bankAccountId: v.bankAccountId,
        amount: v.amount,
        memo: v.memo ?? '',
        clientRequestId: newId(),
      }),
    );
    if (ok) {
      setDialog(null);
      stmt.reload();
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <PageIntro
        title="Shareholder loan"
        lead="Where the owner's money and the corporation's money meet. Every movement is listed with its source. A positive balance means the corporation owes the shareholder."
      />
      <LoadState
        loading={holders.loading}
        error={holders.error}
        hasData={!!holders.data}
        onRetry={holders.reload}
      >
        {holders.data && holders.data.items.length === 0 ? (
          <EmptyState
            icon={<HandCoins aria-hidden />}
            title="No shareholders yet"
            description="Add a shareholder in Settings first."
          />
        ) : holders.data ? (
          <>
            <div className="flex flex-wrap items-end gap-3">
              <select
                aria-label="Shareholder"
                className={cn(inputClasses, 'w-auto')}
                value={selected}
                onChange={(e) => setHolder(e.target.value)}
              >
                {holders.data.items.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name}
                  </option>
                ))}
              </select>
              {canWrite
                ? (Object.keys(ACTIONS) as (keyof typeof ACTIONS)[]).map((k) => (
                    <Button
                      key={k}
                      variant="outline"
                      onClick={() => {
                        action.reset();
                        setDialog(k);
                      }}
                    >
                      {ACTIONS[k].label}
                    </Button>
                  ))
                : null}
            </div>
            <p className="t-meta">
              For something you paid for yourself, enter an expense and choose “Personally by a
              shareholder”.
            </p>
            <LoadState
              loading={stmt.loading}
              error={stmt.error}
              hasData={!!stmt.data}
              onRetry={stmt.reload}
            >
              {stmt.data ? (
                <>
                  {stmt.data.shareholderOwesCorporation ? (
                    <Alert tone="warning" role="status">
                      {stmt.data.advisory} <strong>For accountant review.</strong>
                    </Alert>
                  ) : null}
                  <p className="text-sm">
                    Closing balance:{' '}
                    <strong>
                      <Money value={stmt.data.closingBalance} />
                    </strong>{' '}
                    {stmt.data.shareholderOwesCorporation
                      ? '(the shareholder owes the corporation)'
                      : '(owed to the shareholder)'}
                  </p>
                  {stmt.data.items.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No movements yet.</p>
                  ) : (
                    <Table label="Shareholder loan statement">
                      <TableHeader>
                        <TableRow>
                          <TableHead>Date</TableHead>
                          <TableHead>Movement</TableHead>
                          <TableHead>Source</TableHead>
                          <TableHead className="text-right">Corporation owes less</TableHead>
                          <TableHead className="text-right">Corporation owes more</TableHead>
                          <TableHead className="text-right">Balance</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {stmt.data.items.map((r, i) => (
                          <TableRow key={`${r.entryId}-${i}`}>
                            <TableCell className="num">{r.entryDate}</TableCell>
                            <TableCell>{r.description ?? r.memo ?? ''}</TableCell>
                            <TableCell>{r.sourceType.replace(/_/g, ' ')}</TableCell>
                            <TableCell className="text-right">
                              {Number(r.debit) > 0 ? <Money value={r.debit} /> : ''}
                            </TableCell>
                            <TableCell className="text-right">
                              {Number(r.credit) > 0 ? <Money value={r.credit} /> : ''}
                            </TableCell>
                            <TableCell className="text-right">
                              <Money value={r.balanceOwedToShareholder} />
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  )}
                </>
              ) : null}
            </LoadState>
          </>
        ) : null}
      </LoadState>
      {dialog ? (
        <FormDialog
          open
          onOpenChange={(o) => !o && setDialog(null)}
          title={ACTIONS[dialog].label}
          description={ACTIONS[dialog].lead}
        >
          <form onSubmit={submit} className="flex flex-col gap-4">
            <FormError message={action.error} />
            <SelectField
              name="bankAccountId"
              label="Bank or card account *"
              required
              placeholder="Choose an account"
              options={(banks.data?.items ?? [])
                .filter((b) => b.status === 'active')
                .map((b) => ({ value: b.id, label: b.name }))}
            />
            <TextField
              name="transactionDate"
              label="Date *"
              type="date"
              required
              defaultValue={todayIn(corp.timezone)}
            />
            <TextField name="amount" label="Amount *" required inputMode="decimal" />
            <TextField name="memo" label="Note" />
            <FormActions busy={action.busy} submitLabel="Record" onCancel={() => setDialog(null)} />
          </form>
        </FormDialog>
      ) : null}
    </div>
  );
}
