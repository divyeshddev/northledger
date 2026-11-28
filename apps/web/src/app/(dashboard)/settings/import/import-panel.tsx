'use client';

import * as React from 'react';
import {
  CLIENT_IMPORT_FIELDS,
  IMPORT_MAX_BYTES,
  IMPORT_MAX_ROWS,
  checkClientRows,
  importableRows,
  parseCsv,
  suggestMapping,
  type ClientImportField,
  type ImportRow,
} from '@northledger/domain';
import { FormError } from '@/components/data/forms';
import { Button } from '@/components/ui/button';
import { StatusBadge } from '@/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { apiFetch } from '@/lib/api-fetch';
import { useCorporation } from '../../use-corporation';

type Mapping = Record<ClientImportField, number | null>;
interface Batch {
  id: string;
  fileName: string;
  status: 'imported' | 'reverted';
  rowsReceived: number;
  rowsImported: number;
  rowsSkipped: number;
  rowsRemoved: number | null;
  rowsKept: number | null;
  createdAt: string;
}

async function existingClientNames(path: (suffix: string) => string): Promise<string[]> {
  const names: string[] = [];
  for (let offset = 0; offset < 5000; offset += 100) {
    const page = await apiFetch<{ items: { name: string }[] }>(
      'GET',
      `${path('/clients')}?status=all&limit=100&offset=${offset}`,
    );
    names.push(...page.items.map((c) => c.name));
    if (page.items.length < 100) break;
  }
  return names;
}

export function ImportPanel() {
  const corp = useCorporation();
  const [fileName, setFileName] = React.useState<string | null>(null);
  const [table, setTable] = React.useState<string[][] | null>(null);
  const [mapping, setMapping] = React.useState<Mapping | null>(null);
  const [existing, setExisting] = React.useState<string[]>([]);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [batches, setBatches] = React.useState<Batch[]>([]);

  const canWrite = corp?.can('client.write') ?? false;
  const [version, setVersion] = React.useState(0);
  const reloadBatches = () => setVersion((v) => v + 1);
  const corpPath = corp?.path;
  React.useEffect(() => {
    if (!corpPath) return;
    let live = true;
    apiFetch<{ items: Batch[] }>('GET', corpPath('/imports'))
      .then((r) => live && setBatches(r.items))
      .catch(() => live && setBatches([]));
    return () => {
      live = false;
    };
  }, [corpPath, version]);

  const headers = table?.[0] ?? [];
  const dataRows = React.useMemo(() => (table ? table.slice(1) : []), [table]);
  const checked: ImportRow[] = React.useMemo(
    () =>
      mapping && dataRows.length > 0
        ? checkClientRows(dataRows.slice(0, IMPORT_MAX_ROWS), mapping, existing)
        : [],
    [dataRows, mapping, existing],
  );
  const counts = {
    ok: checked.filter((r) => r.status === 'ok').length,
    duplicate: checked.filter((r) => r.status === 'duplicate').length,
    error: checked.filter((r) => r.status === 'error').length,
  };
  if (!corp) return null;

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    setError(null);
    setNotice(null);
    setTable(null);
    setMapping(null);
    if (!file || !corp) return;
    if (file.size > IMPORT_MAX_BYTES) {
      setError('That file is larger than 1 MB. Split it into smaller files.');
      return;
    }
    try {
      const parsed = parseCsv(await file.text());
      if (parsed.length < 2) {
        setError('The file needs a header row and at least one client row.');
        return;
      }
      setBusy(true);
      setExisting(await existingClientNames(corp.path));
      setFileName(file.name);
      setTable(parsed);
      setMapping(suggestMapping(parsed[0]!));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The file could not be read.');
    } finally {
      setBusy(false);
    }
  }

  async function runImport() {
    if (!corp || !fileName) return;
    setBusy(true);
    setError(null);
    try {
      const r = await apiFetch<{ imported: number; skippedDuplicates: number }>(
        'POST',
        corp.path('/imports/clients'),
        { fileName, rows: importableRows(checked) },
      );
      setNotice(
        `Imported ${r.imported} client${r.imported === 1 ? '' : 's'}` +
          (r.skippedDuplicates ? `, skipped ${r.skippedDuplicates} that already existed.` : '.'),
      );
      setTable(null);
      setMapping(null);
      setFileName(null);
      reloadBatches();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The import could not be completed.');
    } finally {
      setBusy(false);
    }
  }

  async function undo(id: string) {
    if (!corp) return;
    setBusy(true);
    setError(null);
    try {
      const r = await apiFetch<{ removed: number; kept: number }>(
        'POST',
        corp.path(`/imports/${id}/revert`),
      );
      setNotice(
        `Removed ${r.removed} client${r.removed === 1 ? '' : 's'}` +
          (r.kept
            ? `. ${r.kept} stayed because invoices, contracts or contacts now use them.`
            : '.'),
      );
      reloadBatches();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The import could not be undone.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-8">
      <FormError message={error} />
      {notice ? (
        <p role="status" className="text-sm">
          {notice}
        </p>
      ) : null}

      {canWrite ? (
        <section className="flex flex-col gap-4" aria-labelledby="import-file">
          <h2 id="import-file" className="t-section-title">
            1. Choose a file
          </h2>
          <input
            type="file"
            accept=".csv,text/csv"
            onChange={onFile}
            disabled={busy}
            aria-label="CSV file"
          />
          <p className="max-w-prose text-sm text-muted-foreground">
            Up to {IMPORT_MAX_ROWS} clients and 1 MB per file. The first row must be the column
            names. A client whose name already exists is skipped, never merged.
          </p>
        </section>
      ) : (
        <p className="text-sm text-muted-foreground">
          You can see past imports, but your role cannot import or undo them.
        </p>
      )}

      {table && mapping ? (
        <>
          <section className="flex flex-col gap-4" aria-labelledby="import-map">
            <h2 id="import-map" className="t-section-title">
              2. Match the columns
            </h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {CLIENT_IMPORT_FIELDS.map((f) => (
                <label key={f.field} className="flex flex-col gap-1 text-sm">
                  <span>
                    {f.label}
                    {f.required ? ' (required)' : ''}
                  </span>
                  <select
                    className="h-10 rounded-md border border-border-strong bg-background px-2"
                    value={mapping[f.field] ?? ''}
                    onChange={(e) =>
                      setMapping({
                        ...mapping,
                        [f.field]: e.target.value === '' ? null : Number(e.target.value),
                      })
                    }
                  >
                    <option value="">Not in my file</option>
                    {headers.map((h, i) => (
                      <option key={i} value={i}>
                        {h || `Column ${i + 1}`}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
          </section>

          <section className="flex flex-col gap-4" aria-labelledby="import-preview">
            <h2 id="import-preview" className="t-section-title">
              3. Check and import
            </h2>
            {dataRows.length > IMPORT_MAX_ROWS ? (
              <p role="alert" className="text-sm">
                The file has {dataRows.length} rows. Only the first {IMPORT_MAX_ROWS} are checked;
                import the rest in another file.
              </p>
            ) : null}
            <p role="status" className="text-sm">
              {counts.ok} ready, {counts.duplicate} already exist (will be skipped), {counts.error}{' '}
              with problems (will not be imported).
            </p>
            <Table label="Import preview">
              <TableHeader>
                <TableRow>
                  <TableHead>Line</TableHead>
                  <TableHead>Result</TableHead>
                  <TableHead>Name</TableHead>
                  <TableHead>Email</TableHead>
                  <TableHead>What to fix</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {checked.slice(0, 200).map((r) => (
                  <TableRow key={r.line}>
                    <TableCell>{r.line}</TableCell>
                    <TableCell>
                      {r.status === 'ok' ? (
                        <StatusBadge tone="positive">Ready</StatusBadge>
                      ) : r.status === 'duplicate' ? (
                        <StatusBadge tone="warning">Already exists</StatusBadge>
                      ) : (
                        <StatusBadge tone="negative">Problem</StatusBadge>
                      )}
                    </TableCell>
                    <TableCell>{String(r.values.name ?? '')}</TableCell>
                    <TableCell>{String(r.values.email ?? '')}</TableCell>
                    <TableCell>{r.problems.join(' ')}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {checked.length > 200 ? (
              <p className="text-sm text-muted-foreground">
                Showing the first 200 of {checked.length} rows. All of them are checked.
              </p>
            ) : null}
            <div>
              <Button disabled={busy || counts.ok === 0} onClick={runImport}>
                {busy ? 'Importing…' : `Import ${counts.ok} client${counts.ok === 1 ? '' : 's'}`}
              </Button>
            </div>
          </section>
        </>
      ) : null}

      <section className="flex flex-col gap-4" aria-labelledby="import-history">
        <h2 id="import-history" className="t-section-title">
          Past imports
        </h2>
        {batches.length === 0 ? (
          <p className="text-sm text-muted-foreground">No imports yet.</p>
        ) : (
          <Table label="Past imports">
            <TableHeader>
              <TableRow>
                <TableHead>When</TableHead>
                <TableHead>File</TableHead>
                <TableHead>Imported</TableHead>
                <TableHead>Skipped</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {batches.map((b) => (
                <TableRow key={b.id}>
                  <TableCell>{new Date(b.createdAt).toLocaleString()}</TableCell>
                  <TableCell>{b.fileName}</TableCell>
                  <TableCell>{b.rowsImported}</TableCell>
                  <TableCell>{b.rowsSkipped}</TableCell>
                  <TableCell>
                    {b.status === 'imported' ? (
                      <StatusBadge tone="positive">Imported</StatusBadge>
                    ) : (
                      <StatusBadge tone="neutral">
                        {`Undone (${b.rowsRemoved ?? 0} removed${b.rowsKept ? `, ${b.rowsKept} kept` : ''})`}
                      </StatusBadge>
                    )}
                  </TableCell>
                  <TableCell>
                    {b.status === 'imported' && canWrite ? (
                      <Button variant="outline" disabled={busy} onClick={() => undo(b.id)}>
                        Undo import
                      </Button>
                    ) : null}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>
    </div>
  );
}
