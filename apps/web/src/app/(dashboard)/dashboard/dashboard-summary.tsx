'use client';

import { LineChart } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { StatusBadge } from '@/components/ui/badge';
import { useAppContext } from '../app-context';
import { SetupCard } from './setup-card';

const ROLE_LABEL = {
  owner: 'Owner',
  admin: 'Admin',
  bookkeeper: 'Bookkeeper',
  accountant: 'Accountant',
  viewer: 'Viewer',
} as const;

export function DashboardSummary() {
  const { me, selectedCorporationId } = useAppContext();
  const corp = me.corporations.find((c) => c.id === selectedCorporationId);
  const workspace = me.workspaces.find((w) => w.id === corp?.workspaceId);
  return (
    <>
      {corp && workspace ? (
        <Card>
          <CardHeader>
            <CardTitle>{corp.operatingName ?? corp.legalName}</CardTitle>
            <CardDescription>
              {corp.legalName} · workspace “{workspace.name}”
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center gap-3 text-sm">
            <span>Your role</span>
            <StatusBadge tone="neutral">{ROLE_LABEL[corp.role]}</StatusBadge>
            {workspace.status !== 'active' ? (
              <StatusBadge tone="warning">Workspace {workspace.status}: read-only</StatusBadge>
            ) : null}
          </CardContent>
        </Card>
      ) : (
        <EmptyState
          title="You do not have access to a corporation yet"
          description="Ask the workspace owner to give you access to a corporation."
        />
      )}
      <SetupCard />
      <EmptyState
        icon={<LineChart aria-hidden />}
        title="Nothing to show yet"
        description="The dashboard reads from your accounting records. There are none yet: clients, contracts, time and documents are in place, but the features that record money (invoices, expenses and the ledger) are not built in this version. Figures will appear here once they exist; no sample numbers are shown."
      />
    </>
  );
}
