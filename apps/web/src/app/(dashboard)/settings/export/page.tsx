import type { Metadata } from 'next';
import { ExportPanel } from './export-panel';

export const metadata: Metadata = { title: 'Export data', robots: { index: false } };

export default function ExportPage() {
  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-2">
        <h1 className="t-page-title">Export your data</h1>
        <p className="text-sm text-muted-foreground">
          Download every record of this corporation as one file. It stays available if your
          subscription lapses.
        </p>
      </div>
      <ExportPanel />
    </div>
  );
}
