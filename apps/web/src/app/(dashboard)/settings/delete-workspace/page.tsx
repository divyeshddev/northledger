import type { Metadata } from 'next';
import { DeletePanel } from './delete-panel';

export const metadata: Metadata = { title: 'Delete workspace', robots: { index: false } };

export default function DeleteWorkspacePage() {
  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-2">
        <h1 className="t-page-title">Delete workspace</h1>
        <p className="text-sm text-muted-foreground">
          Only the workspace Owner can do this, and it needs a recent two-step sign-in. Deleting
          starts a 30-day waiting period in which you can change your mind.
        </p>
      </div>
      <DeletePanel />
    </div>
  );
}
