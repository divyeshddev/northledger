'use client';

import * as React from 'react';
import { FormError } from '@/components/data/forms';
import { Button } from '@/components/ui/button';
import { apiFetch } from '@/lib/api-fetch';
import { useCorporation } from '../../use-corporation';

interface Manifest {
  generated_at: string;
  tables: { table: string; rows: number }[];
}
const PAGE = 500;

export function ExportPanel() {
  const corp = useCorporation();
  const [busy, setBusy] = React.useState(false);
  const [progress, setProgress] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  if (!corp) return null;

  async function run() {
    if (!corp) return;
    setBusy(true);
    setError(null);
    try {
      const manifest = await apiFetch<Manifest>('GET', corp.path('/export'));
      const data: Record<string, unknown[]> = {};
      for (const [i, t] of manifest.tables.entries()) {
        setProgress(`${t.table} (${i + 1} of ${manifest.tables.length})`);
        const rows: unknown[] = [];
        for (let offset = 0; offset < t.rows || offset === 0; offset += PAGE) {
          const page = await apiFetch<{ rows: unknown[] }>(
            'GET',
            corp.path(
              `/export?table=${encodeURIComponent(t.table)}&offset=${offset}&limit=${PAGE}`,
            ),
          );
          rows.push(...page.rows);
          if (page.rows.length < PAGE) break;
        }
        data[t.table] = rows;
      }
      const file = JSON.stringify(
        {
          corporation: corp.corporationName,
          corporationId: corp.corporationId,
          generatedAt: manifest.generated_at,
          note: 'Amounts are exact decimal text. Uploaded files (receipts, documents) are not included; download them from the Documents page.',
          counts: Object.fromEntries(manifest.tables.map((t) => [t.table, t.rows])),
          tables: data,
        },
        null,
        2,
      );
      const url = URL.createObjectURL(new Blob([file], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `northledger-export-${manifest.generated_at.slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setProgress('Done. Your download has started.');
    } catch (e) {
      setProgress(null);
      setError(e instanceof Error ? e.message : 'The export could not be completed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <FormError message={error} />
      <div>
        <Button disabled={busy} onClick={run}>
          {busy ? 'Exporting…' : 'Download all data'}
        </Button>
      </div>
      <p role="status" className="text-sm text-muted-foreground">
        {progress}
      </p>
      <p className="max-w-prose text-sm text-muted-foreground">
        The file is JSON: every table of this corporation, including the ledger. Uploaded files are
        not in it. Each export is recorded in the audit log.
      </p>
    </div>
  );
}
