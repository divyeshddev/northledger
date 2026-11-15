'use client';

import * as React from 'react';
import { DOCUMENT_TYPES, DOCUMENT_TYPE_LABEL } from '@northledger/domain/business';
import {
  CheckField,
  FormActions,
  FormError,
  SelectField,
  TextField,
} from '@/components/data/forms';
import { FormDialog } from '@/components/data/form-dialog';
import { apiFetch } from '@/lib/api-fetch';
import { formatFileSize } from '@/lib/format';
import { browserSupabase } from '@/lib/supabase/browser';
import { useAction } from '@/lib/use-api';

const MAX_BYTES = 10 * 1024 * 1024;
const ALLOWED = ['application/pdf', 'image/jpeg', 'image/png'];

/**
 * Three steps: the API creates the record and a signed upload URL for the exact path the database chose; the browser uploads the
 * file there; the API then checks the bytes (size, magic numbers) and finalizes. A file that fails the check is deleted.
 */
export function UploadDialog({
  open,
  onOpenChange,
  path,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  path: (suffix: string) => string;
  onDone: () => void;
}) {
  const action = useAction();
  const [file, setFile] = React.useState<File | null>(null);
  const [fileError, setFileError] = React.useState<string | null>(null);

  function pick(f: File | null) {
    setFile(f);
    setFileError(null);
    if (!f) return;
    if (!ALLOWED.includes(f.type)) setFileError('Only PDF, JPEG and PNG files can be uploaded.');
    else if (f.size > MAX_BYTES)
      setFileError(`That file is ${formatFileSize(f.size)}. The limit is 10 MB.`);
    else if (f.size === 0) setFileError('That file is empty.');
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!file || fileError) {
      setFileError(fileError ?? 'Choose a file to upload.');
      return;
    }
    const form = new FormData(e.currentTarget);
    const ok = await action.run(async () => {
      const created = await apiFetch<{ id: string; upload: { path: string; token: string } }>(
        'POST',
        path('/documents'),
        {
          fileName: String(form.get('fileName') || file.name).trim(),
          contentType: file.type,
          fileSize: file.size,
          documentType: String(form.get('documentType') || 'other'),
          isSensitive: form.get('isSensitive') === 'on',
          clientRequestId: crypto.randomUUID(),
        },
      );
      const { error } = await browserSupabase()
        .storage.from('documents')
        .uploadToSignedUrl(created.upload.path, created.upload.token, file, {
          contentType: file.type,
        });
      if (error) throw new Error('The upload did not complete. Please try again.');
      await apiFetch('POST', path(`/documents/${created.id}/finalize`));
      return true;
    });
    if (ok) {
      setFile(null);
      onDone();
    }
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Upload a document"
      description="PDF, JPEG or PNG, up to 10 MB. The file is stored privately."
    >
      <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="upload-file" className="text-sm font-medium">
            File *
          </label>
          <input
            id="upload-file"
            name="file"
            type="file"
            accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
            aria-invalid={!!fileError}
            aria-describedby={fileError ? 'upload-file-error' : undefined}
            className="text-sm file:mr-3 file:rounded-md file:border file:border-border-strong file:bg-transparent file:px-3 file:py-2 file:text-sm"
            onChange={(e) => pick(e.target.files?.[0] ?? null)}
          />
          {fileError ? (
            <p id="upload-file-error" className="text-sm text-negative">
              {fileError}
            </p>
          ) : null}
        </div>
        <TextField
          name="fileName"
          label="Name"
          hint="Leave empty to use the file's name."
          key={file?.name ?? 'none'}
          defaultValue={file?.name ?? ''}
          maxLength={200}
          error={action.fields.fileName}
        />
        <SelectField
          name="documentType"
          label="Type"
          defaultValue="other"
          options={DOCUMENT_TYPES.map((t) => ({ value: t, label: DOCUMENT_TYPE_LABEL[t] }))}
          error={action.fields.documentType}
        />
        <CheckField
          name="isSensitive"
          label="Mark as sensitive"
          defaultChecked
          hint="Sensitive documents are hidden from Viewers."
        />
        <FormError message={action.error} />
        <FormActions
          busy={action.busy}
          submitLabel="Upload"
          busyLabel="Uploading…"
          onCancel={() => onOpenChange(false)}
        />
      </form>
    </FormDialog>
  );
}
