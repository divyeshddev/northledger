'use client';

import * as React from 'react';
import { FormError } from '@/components/data/forms';
import { Button } from '@/components/ui/button';
import { apiFetch } from '@/lib/api-fetch';
import { useAction } from '@/lib/use-api';
import { useAppContext } from '../../app-context';

export function CloseWorkspacePanel() {
  const { me, selectedWorkspaceId } = useAppContext();
  const workspace = me.workspaces.find((w) => w.id === selectedWorkspaceId);
  const action = useAction();
  const [typed, setTyped] = React.useState('');
  const [done, setDone] = React.useState(false);
  if (!workspace) return null;
  const matches = typed.trim() === workspace.name;

  async function close() {
    const ok = await action.run(() => apiFetch('POST', `/workspaces/${selectedWorkspaceId}/close`));
    if (ok !== undefined) setDone(true);
  }

  if (done)
    return (
      <p role="status" className="max-w-prose text-sm">
        This workspace is closed. Everything in it is now read-only. You can still sign in, read and
        export your records. To have records destroyed after the retention period, contact support.
      </p>
    );

  return (
    <div className="flex max-w-prose flex-col gap-6">
      <section className="flex flex-col gap-2" aria-labelledby="kept-h">
        <h2 id="kept-h" className="t-section-title">
          What is kept, and why
        </h2>
        <ul className="list-disc pl-5 text-sm">
          <li>
            Your invoices, expenses, ledger, payroll and other records stay exactly as they are.
            Nothing is deleted when you close.
          </li>
          <li>
            The workspace becomes read-only: you can read and export everything, but not add, change
            or post anything. People you invited keep read access according to their roles.
          </li>
          <li>
            Canadian corporations generally have to keep their books and records for six years after
            the end of the tax year they relate to. That duty is yours as the corporation, not ours,
            and it does not end when you close an account. This is general information, not tax or
            legal advice: confirm your own obligations with your accountant or the Canada Revenue
            Agency.
          </li>
          <li>
            NorthLedger does not destroy statutory records from inside the app. If you want your
            records permanently destroyed once your retention period is over, ask support, who will
            confirm with you first.
          </li>
        </ul>
      </section>
      <section className="flex flex-col gap-2" aria-labelledby="export-h">
        <h2 id="export-h" className="t-section-title">
          Before you close
        </h2>
        <p className="text-sm">
          Download a full export of every corporation first (Settings, Export data), and keep it
          with your own records. Closing needs a recent two-factor sign-in.
        </p>
      </section>
      <section className="flex flex-col gap-3" aria-labelledby="confirm-h">
        <h2 id="confirm-h" className="t-section-title">
          Confirm
        </h2>
        <FormError message={action.error} />
        <label className="flex flex-col gap-1 text-sm">
          <span>
            Type the workspace name <strong>{workspace.name}</strong> to confirm
          </span>
          <input
            className="h-10 rounded-md border border-border-strong bg-background px-3"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            autoComplete="off"
          />
        </label>
        <div>
          <Button variant="destructive" disabled={!matches || action.busy} onClick={close}>
            {action.busy ? 'Closing…' : 'Close this workspace'}
          </Button>
        </div>
      </section>
    </div>
  );
}
