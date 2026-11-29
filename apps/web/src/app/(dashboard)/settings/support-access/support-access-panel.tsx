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
import { useAppContext } from '../../app-context';

interface Grant {
  id: string;
  scope: string;
  reason: string;
  requestedAt: string;
  approvedAt: string | null;
  expiresAt: string | null;
  revokedAt: string | null;
  state: 'pending' | 'active' | 'expired' | 'revoked';
}
interface Data {
  grants: Grant[];
  activity: { id: number | string; action: string; createdAt: string; entityId: string }[];
  role: string;
}
const TONE = {
  pending: 'warning',
  active: 'info',
  expired: 'neutral',
  revoked: 'neutral',
} as const;
const LABEL = {
  pending: 'Waiting for the Owner',
  active: 'Active',
  expired: 'Ended',
  revoked: 'Revoked',
} as const;
const ACTION: Record<string, string> = {
  'support_access.requested': 'Support asked for access',
  'support_access.approved': 'The Owner approved access',
  'support_access.revoked': 'Access was revoked',
  'support_access.read': 'Support looked at the workspace summary',
};
const when = (iso: string) => new Date(iso).toLocaleString();

export function SupportAccessPanel() {
  const { selectedWorkspaceId } = useAppContext();
  const base = `/workspaces/${selectedWorkspaceId}/support-access`;
  const api = useApi<Data>(base);
  const action = useAction();
  const [minutes, setMinutes] = React.useState(60);
  const isOwner = api.data?.role === 'owner';

  async function act(path: string, body?: unknown) {
    const ok = await action.run(() => apiFetch('POST', `${base}/${path}`, body));
    if (ok !== undefined) api.reload();
  }

  return (
    <LoadState loading={api.loading} error={api.error} hasData={!!api.data} onRetry={api.reload}>
      {api.data ? (
        <div className="flex flex-col gap-8">
          <FormError message={action.error} />
          <section className="flex flex-col gap-4" aria-labelledby="grants-h">
            <h2 id="grants-h" className="t-section-title">
              Requests
            </h2>
            {isOwner ? (
              <label className="flex max-w-xs flex-col gap-1 text-sm">
                <span>When you approve, allow access for</span>
                <select
                  className="h-10 rounded-md border border-border-strong bg-background px-2"
                  value={minutes}
                  onChange={(e) => setMinutes(Number(e.target.value))}
                >
                  <option value={15}>15 minutes</option>
                  <option value={60}>1 hour</option>
                  <option value={240}>4 hours</option>
                  <option value={480}>8 hours</option>
                </select>
              </label>
            ) : (
              <p className="text-sm text-muted-foreground">
                Only the workspace Owner can approve a request. You can see what has been asked.
              </p>
            )}
            {api.data.grants.length === 0 ? (
              <p className="text-sm text-muted-foreground">Support has never asked for access.</p>
            ) : (
              <Table label="Support access requests">
                <TableHeader>
                  <TableRow>
                    <TableHead>Asked</TableHead>
                    <TableHead>Reason</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Ends</TableHead>
                    <TableHead>
                      <span className="sr-only">Actions</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {api.data.grants.map((g) => (
                    <TableRow key={g.id}>
                      <TableCell>{when(g.requestedAt)}</TableCell>
                      <TableCell>{g.reason}</TableCell>
                      <TableCell>
                        <StatusBadge tone={TONE[g.state]}>{LABEL[g.state]}</StatusBadge>
                      </TableCell>
                      <TableCell>
                        {g.expiresAt && g.state === 'active' ? when(g.expiresAt) : ''}
                      </TableCell>
                      <TableCell>
                        <div className="flex gap-2">
                          {isOwner && g.state === 'pending' ? (
                            <Button
                              disabled={action.busy}
                              onClick={() => act(`${g.id}/approve`, { minutes })}
                            >
                              Approve
                            </Button>
                          ) : null}
                          {isOwner && (g.state === 'pending' || g.state === 'active') ? (
                            <Button
                              variant="outline"
                              disabled={action.busy}
                              onClick={() => act(`${g.id}/revoke`)}
                            >
                              {g.state === 'pending' ? 'Decline' : 'End access now'}
                            </Button>
                          ) : null}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </section>
          <section className="flex flex-col gap-4" aria-labelledby="log-h">
            <h2 id="log-h" className="t-section-title">
              Activity
            </h2>
            {api.data.activity.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nothing yet.</p>
            ) : (
              <ul className="flex flex-col gap-2 text-sm">
                {api.data.activity.map((a) => (
                  <li key={a.id}>
                    <span className="text-muted-foreground">{when(a.createdAt)}</span>{' '}
                    {ACTION[a.action] ?? a.action}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      ) : null}
    </LoadState>
  );
}
