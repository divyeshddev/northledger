'use client';

import { LoadState } from '@/components/data/state';
import { useApi } from '@/lib/use-api';

interface Summary {
  workspace: { id: string; name: string; status: string; created_at: string };
  subscription: { mode: string; plan: string } | null;
  corporations: { id: string; legal_name: string; province: string }[];
  members_by_role: Record<string, number>;
}

export function WorkspaceSummary({ workspaceId }: { workspaceId: string }) {
  const api = useApi<Summary>(`/admin/workspaces/${workspaceId}/summary`);
  return (
    <LoadState loading={api.loading} error={api.error} hasData={!!api.data} onRetry={api.reload}>
      {api.data ? (
        <div className="flex max-w-prose flex-col gap-4 text-sm">
          <p>
            This look was recorded in the workspace&apos;s audit log, where its Owner can read it.
          </p>
          <dl className="grid grid-cols-[10rem_1fr] gap-y-1">
            <dt className="text-muted-foreground">Name</dt>
            <dd>{api.data.workspace.name}</dd>
            <dt className="text-muted-foreground">State</dt>
            <dd>{api.data.workspace.status}</dd>
            <dt className="text-muted-foreground">Plan</dt>
            <dd>
              {api.data.subscription
                ? `${api.data.subscription.plan} (${api.data.subscription.mode})`
                : 'none'}
            </dd>
            <dt className="text-muted-foreground">Members</dt>
            <dd>
              {Object.entries(api.data.members_by_role)
                .map(([role, n]) => `${n} ${role}`)
                .join(', ') || 'none'}
            </dd>
          </dl>
          <h2 className="t-section-title">Corporations</h2>
          <ul className="list-disc pl-5">
            {api.data.corporations.map((c) => (
              <li key={c.id}>
                {c.legal_name} ({c.province})
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </LoadState>
  );
}
