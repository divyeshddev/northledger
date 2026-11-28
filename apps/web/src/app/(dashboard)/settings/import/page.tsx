import type { Metadata } from 'next';
import { ImportPanel } from './import-panel';

export const metadata: Metadata = { title: 'Import clients', robots: { index: false } };

export default function ImportPage() {
  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-2">
        <h1 className="t-page-title">Import clients</h1>
        <p className="max-w-prose text-sm text-muted-foreground">
          Bring clients in from a CSV file. You choose which column feeds which field and see every
          problem before anything is saved. An import can be undone afterwards.
        </p>
      </div>
      <ImportPanel />
    </div>
  );
}
