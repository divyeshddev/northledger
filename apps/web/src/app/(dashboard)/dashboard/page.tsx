import type { Metadata } from 'next';
import { DashboardSummary } from './dashboard-summary';

export const metadata: Metadata = { title: 'Dashboard', robots: { index: false } };

export default function DashboardPage() {
  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-2">
        <h1 className="t-page-title">Dashboard</h1>
        <p className="text-sm text-muted-foreground">Your corporation’s position at a glance.</p>
      </div>
      <DashboardSummary />
    </div>
  );
}
