import { createDocumentSchema } from '@northledger/validation';
import { dbCall } from '@/server/api/db';
import { withTenant } from '@/server/api/guards';
import { RATES } from '@/server/api/rate-limit';
import { json } from '@/server/api/respond';
import { parseJson } from '@/server/api/validate';
import { signedUploadFor } from '@/server/services/documents';

export const GET = withTenant({ capability: 'document.read' }, async (_request, ctx) => {
  // explicit corporation predicate on every tenant query (TENANT-ISOLATION §2); RLS applies as well
  const rows = await dbCall(
    ctx.supabase
      .from('documents')
      .select(
        'id, document_type, file_name, content_type, file_size, status, is_sensitive, created_at',
      )
      .eq('corporation_id', ctx.corporationId)
      .eq('status', 'available')
      .order('created_at', { ascending: false })
      .limit(100),
  );
  return json({ items: rows });
});

/**
 * Step 1 of an upload. The DATABASE creates the row and the storage path (a client can never choose a path); the server
 * then issues a signed upload URL for exactly that path. Step 2 (the browser uploads) and step 3 (finalize) follow.
 */
export const POST = withTenant(
  { capability: 'document.write', rate: RATES.upload, rateKey: 'upload' },
  async (request, ctx) => {
    const b = await parseJson(request, createDocumentSchema);
    const rows = await dbCall(
      ctx.supabase.rpc('create_document', {
        p_corporation_id: ctx.corporationId,
        p_file_name: b.fileName,
        p_content_type: b.contentType,
        p_file_size: b.fileSize,
        p_document_type: b.documentType,
        p_is_sensitive: b.isSensitive,
        p_client_request_id: b.clientRequestId,
      }),
    );
    const row = rows[0]!;
    const upload = await signedUploadFor(row.storage_path);
    return json(
      {
        id: row.document_id,
        upload: {
          url: upload.url,
          token: upload.token,
          path: upload.path,
          contentType: b.contentType,
        },
      },
      { status: 201 },
    );
  },
);
