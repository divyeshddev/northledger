'use client';

import Link from 'next/link';
import * as React from 'react';
import { CheckField, FormError, TextField } from '@/components/data/forms';
import { LoadState } from '@/components/data/state';
import { Button } from '@/components/ui/button';
import { apiFetch } from '@/lib/api-fetch';
import { useAction, useApi } from '@/lib/use-api';
import { useAppContext } from '../../app-context';

interface DeletionStatus {
  status: 'none' | 'requested' | 'cancelled' | 'sealed' | 'erasure_due' | 'erased';
  grace_ends_at?: string;
  retention_until?: string | null;
  can_cancel?: boolean;
}
const day = (iso: string | null | undefined) => (iso ? iso.slice(0, 10) : null);

export function DeletePanel() {
  const { selectedWorkspaceId } = useAppContext();
  const path = `/workspaces/${selectedWorkspaceId}/deletion`;
  const api = useApi<DeletionStatus>(path);
  const action = useAction();
  const [name, setName] = React.useState('');
  const [ack, setAck] = React.useState(false);
  const [billingNote, setBillingNote] = React.useState<string | null>(null);

  async function request() {
    const res = await action.run(() =>
      apiFetch<{ billing?: string }>('POST', path, { confirmName: name, exportAcknowledged: ack }),
    );
    if (res) {
      setBillingNote(
        res.billing === 'failed'
          ? 'We could not stop your subscription from renewing. Open Billing and cancel it there so you are not charged.'
          : null,
      );
      api.reload();
    }
  }
  async function cancel() {
    const res = await action.run(() => apiFetch<{ billing?: string }>('DELETE', path));
    if (res) {
      setBillingNote(
        res.billing === 'failed'
          ? 'Your deletion request was cancelled, but we could not resume your subscription. Check Billing.'
          : null,
      );
      api.reload();
    }
  }

  const s = api.data;
  return (
    <LoadState loading={api.loading} error={api.error} hasData={!!s} onRetry={api.reload}>
      {s ? (
        <div className="flex flex-col gap-6">
          <section aria-labelledby="keep-h" className="flex flex-col gap-2 rounded-lg border p-4">
            <h2 id="keep-h" className="text-sm font-semibold">
              What deleting means
            </h2>
            <ul className="list-disc pl-5 text-sm text-muted-foreground">
              <li>
                The workspace becomes read-only straight away. Your subscription stops renewing.
              </li>
              <li>
                Canadian corporations generally must keep their books and records for six years from
                the end of the tax year they relate to. NorthLedger therefore keeps a workspace that
                holds accounting entries, read-only and sealed, until six years after its latest
                fiscal year ends. A workspace with no accounting entries is erased after the 30
                days. This is general information, not legal or tax advice; ask your accountant.
              </li>
              <li>
                Closing an account is not the same as destroying records. Erasing is permanent and
                cannot be undone.
              </li>
            </ul>
            <p className="text-sm">
              <Link className="underline" href="/settings/export">
                Export your data first
              </Link>
              : a complete copy of every record.
            </p>
          </section>

          {billingNote ? (
            <p role="status" className="text-sm">
              {billingNote}
            </p>
          ) : null}
          <FormError message={action.error} />

          {s.status === 'requested' ? (
            <section className="flex flex-col gap-3 rounded-lg border p-4" aria-live="polite">
              <p className="text-sm">
                Deletion is requested. The waiting period ends on{' '}
                <strong>{day(s.grace_ends_at)}</strong>.
                {s.retention_until
                  ? ` Your records will then be kept, read-only, until ${day(s.retention_until)}.`
                  : ' Nothing needs to be retained, so the workspace will then be erased.'}
              </p>
              <div>
                <Button disabled={action.busy} onClick={cancel}>
                  Cancel deletion
                </Button>
              </div>
            </section>
          ) : s.status === 'sealed' ? (
            <p className="text-sm">
              The waiting period is over. Your records are sealed and read-only until{' '}
              <strong>{day(s.retention_until)}</strong>, then they will be erased.
            </p>
          ) : s.status === 'erasure_due' ? (
            <p className="text-sm">This workspace is queued for permanent erasure.</p>
          ) : (
            <form
              className="flex flex-col gap-4 rounded-lg border p-4"
              onSubmit={(e) => {
                e.preventDefault();
                void request();
              }}
            >
              {s.retention_until ? (
                <p className="text-sm text-muted-foreground">
                  This workspace holds accounting entries. If you continue, they would be kept
                  read-only until {day(s.retention_until)}.
                </p>
              ) : null}
              <TextField
                name="confirmName"
                label="Type the workspace name to confirm"
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoComplete="off"
              />
              <CheckField
                name="ack"
                label="I have exported my records, or I accept deleting without an export."
                checked={ack}
                onChange={(e) => setAck(e.target.checked)}
              />
              <div>
                <Button
                  type="submit"
                  variant="destructive"
                  disabled={action.busy || !ack || !name.trim()}
                >
                  Request deletion
                </Button>
              </div>
            </form>
          )}
        </div>
      ) : null}
    </LoadState>
  );
}
