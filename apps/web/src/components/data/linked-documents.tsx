'use client';

import * as React from 'react';
import Link from 'next/link';
import { FileText, Link2, Unlink } from 'lucide-react';
import { LoadState } from '@/components/data/state';
import { FormError } from '@/components/data/forms';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { inputClasses } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { apiFetch } from '@/lib/api-fetch';
import { formatDate } from '@/lib/format';
import { useAction, useApi } from '@/lib/use-api';
import { cn } from '@/lib/utils';
import { DOCUMENT_TYPE_LABEL, type DocumentType } from '@northledger/domain/business';

interface LinkedDoc {
  id: string;
  fileName: string;
  documentType: DocumentType;
  createdAt: string;
  tags: string[];
}

/**
 * Documents linked to a client or a contract. `basePath` is `/corporations/<id>/clients/<clientId>` (or contracts); linking uses
 * the document library of the same corporation. Unlinking never deletes the document.
 */
export function LinkedDocuments({
  basePath,
  libraryPath,
  canLink,
}: {
  basePath: string;
  /** `/corporations/<id>/documents` */
  libraryPath: string;
  canLink: boolean;
}) {
  const linked = useApi<{ items: LinkedDoc[] }>(`${basePath}/documents`);
  const library = useApi<{ items: LinkedDoc[] }>(canLink ? `${libraryPath}?limit=100` : null);
  const action = useAction();
  const [choice, setChoice] = React.useState('');
  const linkedIds = new Set((linked.data?.items ?? []).map((d) => d.id));
  const choices = (library.data?.items ?? []).filter((d) => !linkedIds.has(d.id));

  async function link() {
    if (!choice) return;
    const ok = await action.run(() =>
      apiFetch('POST', `${basePath}/documents`, { documentId: choice }),
    );
    if (ok) {
      setChoice('');
      linked.reload();
    }
  }
  async function unlink(id: string) {
    const ok = await action.run(() => apiFetch('DELETE', `${basePath}/documents/${id}`));
    if (ok) linked.reload();
  }

  return (
    <div className="flex flex-col gap-4">
      {canLink ? (
        <div className="flex flex-wrap items-end gap-2">
          <div className="flex min-w-56 flex-1 flex-col gap-1.5 sm:max-w-md">
            <label htmlFor="link-doc" className="text-sm font-medium">
              Link a document from your library
            </label>
            <select
              id="link-doc"
              className={cn(inputClasses)}
              value={choice}
              onChange={(e) => setChoice(e.target.value)}
            >
              <option value="">Choose a document…</option>
              {choices.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.fileName}
                </option>
              ))}
            </select>
          </div>
          <Button onClick={link} disabled={!choice || action.busy}>
            <Link2 aria-hidden /> Link
          </Button>
          <Link href="/documents" className="text-sm underline underline-offset-4">
            Upload a new document
          </Link>
        </div>
      ) : null}
      <FormError message={action.error} />
      <LoadState
        loading={linked.loading}
        error={linked.error}
        hasData={!!linked.data}
        onRetry={linked.reload}
        rows={2}
      >
        {linked.data && linked.data.items.length === 0 ? (
          <EmptyState
            icon={<FileText aria-hidden />}
            title="No documents linked"
            description="Link contracts, statements of work or correspondence from your document library so they are one click away."
          />
        ) : linked.data ? (
          <Table label="Linked documents">
            <TableHeader>
              <TableRow>
                <TableHead>Document</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Added</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {linked.data.items.map((d) => (
                <TableRow key={d.id}>
                  <TableCell>
                    <Link
                      href={`/documents?doc=${d.id}`}
                      className="font-medium underline-offset-4 hover:underline"
                    >
                      {d.fileName}
                    </Link>
                  </TableCell>
                  <TableCell>{DOCUMENT_TYPE_LABEL[d.documentType]}</TableCell>
                  <TableCell>{formatDate(d.createdAt.slice(0, 10))}</TableCell>
                  <TableCell className="text-right">
                    {canLink ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => unlink(d.id)}
                        disabled={action.busy}
                        aria-label={`Unlink ${d.fileName}`}
                      >
                        <Unlink aria-hidden /> Unlink
                      </Button>
                    ) : null}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : null}
      </LoadState>
    </div>
  );
}
