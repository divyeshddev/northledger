import type { Metadata } from 'next';
import { JobRuns } from './job-runs';
import { TenantList } from './tenant-list';

export const metadata: Metadata = { title: 'Platform admin', robots: { index: false } };

export default function AdminHome() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h1 className="t-page-title">Tenants</h1>
        <p className="max-w-prose text-sm text-muted-foreground">
          Workspace names, state, plan and counts only. You cannot see any business records. To look
          inside a workspace, ask its Owner for access; they approve, and every look is logged where
          they can read it.
        </p>
      </div>
      <TenantList />
      <section className="flex flex-col gap-3" aria-labelledby="jobs-h">
        <h2 id="jobs-h" className="t-section-title">
          Scheduled jobs
        </h2>
        <JobRuns />
      </section>
    </div>
  );
}
