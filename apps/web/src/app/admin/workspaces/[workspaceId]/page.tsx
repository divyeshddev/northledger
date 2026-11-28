import type { Metadata } from 'next';
import { WorkspaceSummary } from './workspace-summary';

export const metadata: Metadata = { title: 'Workspace summary', robots: { index: false } };

export default async function SummaryPage({
  params,
}: {
  params: Promise<{ workspaceId: string }>;
}) {
  const { workspaceId } = await params;
  return (
    <div className="flex flex-col gap-6">
      <h1 className="t-page-title">Workspace summary</h1>
      <WorkspaceSummary workspaceId={workspaceId} />
    </div>
  );
}
