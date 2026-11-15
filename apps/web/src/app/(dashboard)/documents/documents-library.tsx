'use client';

import * as React from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Eye, FolderOpen, Search, Upload } from 'lucide-react';
import {
  DOCUMENT_TYPES,
  DOCUMENT_TYPE_LABEL,
  type DocumentType,
} from '@northledger/domain/business';
import { LoadState, PageIntro, Pager } from '@/components/data/state';
import { StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Input, inputClasses } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatDate, formatFileSize } from '@/lib/format';
import { useApi } from '@/lib/use-api';
import { useDebounced } from '@/lib/use-debounced';
import { cn } from '@/lib/utils';
import { useCorporation } from '../use-corporation';
import { DocumentDialog } from './document-dialog';
import { UploadDialog } from './upload-dialog';

export interface DocumentRow {
  id: string;
  documentType: DocumentType;
  fileName: string;
  contentType: string;
  fileSize: number;
  status: 'available' | 'archived';
  isSensitive: boolean;
  tags: string[];
  description: string | null;
  createdAt: string;
}
const LIMIT = 25;

export function DocumentsLibrary() {
  const corp = useCorporation();
  const router = useRouter();
  const search = useSearchParams();
  const openId = search.get('doc');
  const [q, setQ] = React.useState('');
  const [type, setType] = React.useState('');
  const [tag, setTag] = React.useState('');
  const [clientId, setClientId] = React.useState('');
  const [status, setStatus] = React.useState<'available' | 'archived'>('available');
  const [offset, setOffset] = React.useState(0);
  const [uploading, setUploading] = React.useState(false);
  const term = useDebounced(q.trim(), 300);
  const tagTerm = useDebounced(tag.trim().toLowerCase(), 300);
  const query = new URLSearchParams({
    status,
    limit: String(LIMIT),
    offset: String(offset),
    ...(term ? { q: term } : {}),
    ...(type ? { type } : {}),
    ...(tagTerm ? { tag: tagTerm } : {}),
    ...(clientId ? { clientId } : {}),
  });
  const api = useApi<{ items: DocumentRow[]; total: number }>(
    corp ? corp.path(`/documents?${query}`) : null,
  );
  const clients = useApi<{ items: { id: string; name: string }[] }>(
    corp && corp.can('client.read') ? corp.path('/clients?limit=100&status=all') : null,
  );
  if (!corp) return null;
  const canWrite = corp.can('document.write');
  const filtered =
    term !== '' || type !== '' || tagTerm !== '' || clientId !== '' || status !== 'available';
  const close = () => router.replace('/documents');

  return (
    <div className="flex flex-col gap-6">
      <PageIntro
        title="Documents"
        lead="Contracts, receipts, statements and corporate records in one private library. Files are stored privately and shown only to people with access to this corporation."
        actions={
          canWrite ? (
            <Button onClick={() => setUploading(true)}>
              <Upload aria-hidden /> Upload a document
            </Button>
          ) : null
        }
      />
      <div className="flex flex-wrap gap-3">
        <div className="relative min-w-56 flex-1 sm:max-w-sm">
          <Search
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="search"
            aria-label="Search documents"
            placeholder="Search by name or description"
            className="pl-9"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setOffset(0);
            }}
          />
        </div>
        <select
          aria-label="Type"
          className={cn(inputClasses, 'w-auto')}
          value={type}
          onChange={(e) => {
            setType(e.target.value);
            setOffset(0);
          }}
        >
          <option value="">All types</option>
          {DOCUMENT_TYPES.map((t) => (
            <option key={t} value={t}>
              {DOCUMENT_TYPE_LABEL[t]}
            </option>
          ))}
        </select>
        {clients.data ? (
          <select
            aria-label="Client"
            className={cn(inputClasses, 'w-auto')}
            value={clientId}
            onChange={(e) => {
              setClientId(e.target.value);
              setOffset(0);
            }}
          >
            <option value="">All clients</option>
            {clients.data.items.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        ) : null}
        <Input
          aria-label="Tag"
          placeholder="Tag"
          className="w-32"
          value={tag}
          onChange={(e) => {
            setTag(e.target.value);
            setOffset(0);
          }}
        />
        <select
          aria-label="Show"
          className={cn(inputClasses, 'w-auto')}
          value={status}
          onChange={(e) => {
            setStatus(e.target.value as typeof status);
            setOffset(0);
          }}
        >
          <option value="available">Current documents</option>
          <option value="archived">Archived documents</option>
        </select>
      </div>
      <LoadState loading={api.loading} error={api.error} hasData={!!api.data} onRetry={api.reload}>
        {api.data && api.data.items.length === 0 ? (
          <EmptyState
            icon={<FolderOpen aria-hidden />}
            title={filtered ? 'No documents match' : 'No documents yet'}
            description={
              filtered
                ? 'Try a different search or filter.'
                : 'Upload a PDF or image (up to 10 MB). Receipts, signed contracts and statements are the usual first ones.'
            }
            action={
              canWrite && !filtered ? (
                <Button onClick={() => setUploading(true)}>
                  <Upload aria-hidden /> Upload a document
                </Button>
              ) : undefined
            }
          />
        ) : api.data ? (
          <>
            <Table label="Documents">
              <TableHeader>
                <TableRow>
                  <TableHead>Document</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Tags</TableHead>
                  <TableHead numeric>Size</TableHead>
                  <TableHead>Added</TableHead>
                  <TableHead className="text-right">Open</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {api.data.items.map((d) => (
                  <TableRow key={d.id}>
                    <TableCell>
                      <button
                        type="button"
                        className="text-left font-medium underline-offset-4 hover:underline"
                        onClick={() => router.replace(`/documents?doc=${d.id}`)}
                      >
                        {d.fileName}
                      </button>
                      {d.isSensitive ? (
                        <div className="mt-0.5">
                          <StatusBadge tone="warning">Sensitive</StatusBadge>
                        </div>
                      ) : null}
                    </TableCell>
                    <TableCell>{DOCUMENT_TYPE_LABEL[d.documentType]}</TableCell>
                    <TableCell className="text-sm">
                      {d.tags.length ? (
                        d.tags.join(', ')
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell numeric>{formatFileSize(d.fileSize)}</TableCell>
                    <TableCell className="whitespace-nowrap">
                      {formatDate(d.createdAt.slice(0, 10))}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        size="sm"
                        variant="outline"
                        aria-label={`Open ${d.fileName}`}
                        onClick={() => router.replace(`/documents?doc=${d.id}`)}
                      >
                        <Eye aria-hidden />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <Pager offset={offset} limit={LIMIT} total={api.data.total} onChange={setOffset} />
          </>
        ) : null}
      </LoadState>
      <UploadDialog
        open={uploading}
        onOpenChange={setUploading}
        path={corp.path}
        onDone={() => {
          setUploading(false);
          api.reload();
        }}
      />
      {openId ? (
        <DocumentDialog
          documentId={openId}
          path={corp.path}
          canWrite={canWrite}
          onClose={close}
          onChanged={api.reload}
        />
      ) : null}
    </div>
  );
}
