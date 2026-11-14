import type { Metadata } from 'next';
import { LineChart } from 'lucide-react';
import { EmptyState } from '@/components/ui/empty-state';

export const metadata: Metadata = { title: 'Dashboard', robots: { index: false } };

export default function DashboardPage() {
  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-2">
        <h1 className="t-page-title">Dashboard</h1>
        <p className="text-sm text-muted-foreground">Your corporation’s position at a glance.</p>
      </div>
      <EmptyState
        icon={<LineChart aria-hidden />}
        title="Nothing to show yet"
        description="The dashboard reads from your accounting records. There are none yet, and the features that create them (invoices, expenses and the ledger) are not built in this version. Figures will appear here once they exist; no sample numbers are shown."
      />
    </div>
  );
}
