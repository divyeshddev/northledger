import type { Metadata } from 'next';
import { CloseWorkspacePanel } from './close-workspace-panel';

export const metadata: Metadata = { title: 'Close workspace', robots: { index: false } };

export default function CloseWorkspacePage() {
  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-2">
        <h1 className="t-page-title">Close this workspace</h1>
        <p className="max-w-prose text-sm text-muted-foreground">
          Closing ends your subscription use of NorthLedger for this workspace. It does not destroy
          your accounting records. Read what is kept before you decide.
        </p>
      </div>
      <CloseWorkspacePanel />
    </div>
  );
}
