'use client';

import * as React from 'react';
import { FormError } from '@/components/data/forms';
import { LoadState } from '@/components/data/state';
import { StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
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

interface Tenant {
  workspaceId: string;
  name: string;
  status: string;
  createdAt: string;
  mode: string | null;
  planKey: string | null;
  corporations: number;
  members: number;
}

export function TenantList() {
  const api = useApi<{ items: Tenant[] }>('/admin/tenants?limit=100');
  const action = useAction();
  const [target, setTarget] = React.useState<Tenant | null>(null);
  const [reason, setReason] = React.useState('');
  const [sent, setSent] = React.useState<string | null>(null);

  async function request() {
    if (!target) return;
    const ok = await action.run(() =>
      apiFetch('POST', '/admin/support-access', { workspaceId: target.workspaceId, reason }),
    );
    if (ok !== undefined) {
      setSent(`Asked the owner of ${target.name}. They will see the request under Support access.`);
      setTarget(null);
      setReason('');
    }
  }

  return (
    <LoadState loading={api.loading} error={api.error} hasData={!!api.data} onRetry={api.reload}>
      <div className="flex flex-col gap-6">
        {sent ? (
          <p role="status" className="text-sm">
            {sent}
          </p>
        ) : null}
        <Table label="Tenants">
          <TableHeader>
            <TableRow>
              <TableHead>Workspace</TableHead>
              <TableHead>State</TableHead>
              <TableHead>Plan</TableHead>
              <TableHead numeric>Corporations</TableHead>
              <TableHead numeric>Members</TableHead>
              <TableHead>Created</TableHead>
              <TableHead>
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {(api.data?.items ?? []).map((t) => (
              <TableRow key={t.workspaceId}>
                <TableCell>{t.name}</TableCell>
                <TableCell>
                  <StatusBadge tone={t.status === 'active' ? 'positive' : 'warning'}>
                    {t.status}
                  </StatusBadge>{' '}
                  {t.mode ? <span className="text-muted-foreground">{t.mode}</span> : null}
                </TableCell>
                <TableCell>{t.planKey ?? ''}</TableCell>
                <TableCell numeric>{t.corporations}</TableCell>
                <TableCell numeric>{t.members}</TableCell>
                <TableCell>{t.createdAt.slice(0, 10)}</TableCell>
                <TableCell>
                  <div className="flex gap-2">
                    <Button variant="outline" onClick={() => setTarget(t)}>
                      Request access
                    </Button>
                    <a
                      className="inline-flex h-10 items-center underline underline-offset-4"
                      href={`/admin/workspaces/${t.workspaceId}`}
                    >
                      Summary
                    </a>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {target ? (
          <section className="flex max-w-prose flex-col gap-3" aria-labelledby="req-h">
            <h2 id="req-h" className="t-section-title">
              Ask {target.name} for access
            </h2>
            <FormError message={action.error} />
            <label className="flex flex-col gap-1 text-sm">
              <span>Why do you need to look? The owner reads this.</span>
              <textarea
                className="min-h-24 rounded-md border border-border-strong bg-background p-2"
                value={reason}
                maxLength={500}
                onChange={(e) => setReason(e.target.value)}
              />
            </label>
            <div className="flex gap-2">
              <Button disabled={action.busy || reason.trim().length < 5} onClick={request}>
                Send request
              </Button>
              <Button variant="outline" onClick={() => setTarget(null)}>
                Cancel
              </Button>
            </div>
          </section>
        ) : null}
      </div>
    </LoadState>
  );
}
