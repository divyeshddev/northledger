'use client';

import * as React from 'react';
import Link from 'next/link';
import { Archive, Download, ExternalLink, RotateCcw } from 'lucide-react';
import {
  DOCUMENT_TYPES,
  DOCUMENT_TYPE_LABEL,
  isPreviewable,
  type DocumentType,
} from '@northledger/domain/business';
import {
  AreaField,
  CheckField,
  FormActions,
  FormError,
  SelectField,
  TextField,
  formValues,
} from '@/components/data/forms';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { apiFetch } from '@/lib/api-fetch';
import { formatFileSize, formatTimestamp } from '@/lib/format';
import { useAction, useApi } from '@/lib/use-api';

interface Detail {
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
  clients: { id: string; name: string }[];
  contracts: { id: string; contractNumber: string; title: string }[];
}

/** Preview (same origin, after the tenant check), download (short-lived signed URL), rename, retag, retype, archive. */
export function DocumentDialog({
  documentId,
  path,
  canWrite,
  onClose,
  onChanged,
}: {
  documentId: string;
  path: (suffix: string) => string;
  canWrite: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const api = useApi<Detail>(path(`/documents/${documentId}`));
  const action = useAction();
  const dl = useAction();
  const d = api.data;

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = formValues(e.currentTarget);
    const body = {
      fileName: v.fileName,
      documentType: v.documentType,
      tags: (v.tags ?? '')
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
      description: v.description ?? '',
      isSensitive: new FormData(e.currentTarget).get('isSensitive') === 'on',
    };
    if (await action.run(() => apiFetch('PATCH', path(`/documents/${documentId}`), body))) {
      api.reload();
      onChanged();
    }
  }
  async function setArchived(archived: boolean) {
    if (await action.run(() => apiFetch('PATCH', path(`/documents/${documentId}`), { archived }))) {
      api.reload();
      onChanged();
    }
  }
  async function download() {
    const r = await dl.run(() =>
      apiFetch<{ url: string }>('GET', path(`/documents/${documentId}/download`)),
    );
    if (r) window.location.assign(r.url);
  }
  const previewUrl = `/api/v1${path(`/documents/${documentId}/preview`)}`;

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-4xl">
        <DialogHeader>
          <DialogTitle>{d?.fileName ?? 'Document'}</DialogTitle>
          <DialogDescription>
            {d
              ? `${DOCUMENT_TYPE_LABEL[d.documentType]} · ${formatFileSize(d.fileSize)} · added ${formatTimestamp(d.createdAt)}`
              : 'Loading…'}
          </DialogDescription>
        </DialogHeader>
        {api.error ? (
          <Alert tone="negative" role="alert">
            {api.error}
          </Alert>
        ) : null}
        {!d && !api.error ? <Skeleton className="h-64 w-full" /> : null}
        {d ? (
          <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
            <div className="flex min-h-64 flex-col gap-2">
              {isPreviewable(d.contentType) ? (
                d.contentType === 'application/pdf' ? (
                  <iframe
                    title={`Preview of ${d.fileName}`}
                    src={previewUrl}
                    className="h-[60dvh] w-full rounded-md border border-border bg-card"
                  />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element -- same-origin streamed bytes, not an optimizable static asset
                  <img
                    alt={`Preview of ${d.fileName}`}
                    src={previewUrl}
                    className="max-h-[60dvh] w-full rounded-md border border-border bg-card object-contain"
                  />
                )
              ) : (
                <p className="text-sm text-muted-foreground">
                  This file type cannot be previewed. Download it instead.
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" onClick={download} disabled={dl.busy}>
                  <Download aria-hidden /> Download
                </Button>
                <Button variant="outline" size="sm" asChild>
                  <a href={previewUrl} target="_blank" rel="noopener noreferrer">
                    <ExternalLink aria-hidden /> Open in a new tab
                  </a>
                </Button>
              </div>
              <FormError message={dl.error} />
            </div>
            <div className="flex flex-col gap-4">
              {d.clients.length + d.contracts.length > 0 ? (
                <div className="text-sm">
                  <div className="t-table-head pb-1">Linked to</div>
                  <ul className="flex flex-col gap-1">
                    {d.clients.map((c) => (
                      <li key={c.id}>
                        Client:{' '}
                        <Link className="underline underline-offset-4" href={`/clients/${c.id}`}>
                          {c.name}
                        </Link>
                      </li>
                    ))}
                    {d.contracts.map((c) => (
                      <li key={c.id}>
                        Contract:{' '}
                        <Link className="underline underline-offset-4" href={`/contracts/${c.id}`}>
                          {c.contractNumber} · {c.title}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {canWrite ? (
                <form
                  onSubmit={save}
                  className="flex flex-col gap-4"
                  noValidate
                  key={`${d.fileName}${d.tags.join()}${d.description}${d.documentType}${d.isSensitive}`}
                >
                  <TextField
                    name="fileName"
                    label="Name"
                    defaultValue={d.fileName}
                    required
                    maxLength={200}
                    error={action.fields.fileName}
                  />
                  <SelectField
                    name="documentType"
                    label="Type"
                    defaultValue={d.documentType}
                    options={DOCUMENT_TYPES.map((t) => ({
                      value: t,
                      label: DOCUMENT_TYPE_LABEL[t],
                    }))}
                    error={action.fields.documentType}
                  />
                  <TextField
                    name="tags"
                    label="Tags"
                    hint="Separate with commas. Lower-case letters, digits, spaces, - and _."
                    defaultValue={d.tags.join(', ')}
                    error={action.fields.tags}
                  />
                  <AreaField
                    name="description"
                    label="Description"
                    defaultValue={d.description ?? ''}
                    maxLength={1000}
                    className="[&_textarea]:min-h-16"
                    error={action.fields.description}
                  />
                  <CheckField
                    name="isSensitive"
                    label="Sensitive"
                    defaultChecked={d.isSensitive}
                    hint="Hidden from Viewers."
                  />
                  <FormError message={action.error} />
                  <FormActions
                    busy={action.busy}
                    submitLabel="Save details"
                    extra={
                      d.status === 'available' ? (
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() =>
                            window.confirm(
                              'Archive this document? It leaves the current list but is kept.',
                            ) && setArchived(true)
                          }
                          disabled={action.busy}
                        >
                          <Archive aria-hidden /> Archive
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => setArchived(false)}
                          disabled={action.busy}
                        >
                          <RotateCcw aria-hidden /> Restore
                        </Button>
                      )
                    }
                  />
                </form>
              ) : (
                <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                  <dt className="text-muted-foreground">Tags</dt>
                  <dd>{d.tags.join(', ') || '—'}</dd>
                  <dt className="text-muted-foreground">Description</dt>
                  <dd>{d.description ?? '—'}</dd>
                </dl>
              )}
            </div>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
