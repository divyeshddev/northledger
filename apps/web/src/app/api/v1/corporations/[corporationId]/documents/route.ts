import { createDocumentSchema, documentListQuery } from '@northledger/validation';
import { dbCall, dbPage } from '@/server/api/db';
import { withTenant } from '@/server/api/guards';
import { RATES } from '@/server/api/rate-limit';
import { json } from '@/server/api/respond';
import { DOCUMENT_COLUMNS } from '@/server/api/resources';
import { searchPattern, toApi } from '@/server/api/rows';
import { parseJson, parseQuery } from '@/server/api/validate';
import { syncFilter, syncMeta, syncOrder, syncStart } from '@/server/api/sync';
import { assertEntitlement } from '@/server/billing/entitlement';
import { signedUploadFor } from '@/server/services/documents';

/**
 * The library: search by name, description or tag; filter by type, tag, client, contract and status. RLS hides documents marked
 * sensitive from roles that may not read them; the explicit corporation predicate is the second line.
 */
export const GET = withTenant({ capability: 'document.read' }, async (request, ctx) => {
  const q = parseQuery(request, documentListQuery);
  const startedAt = syncStart();
  let ids: string[] | null = null;
  if (q.clientId || q.contractId) {
    const links = q.clientId
      ? await dbCall(
          ctx.supabase
            .from('client_documents')
            .select('document_id')
            .eq('corporation_id', ctx.corporationId)
            .eq('client_id', q.clientId)
            .limit(1000),
        )
      : await dbCall(
          ctx.supabase
            .from('contract_documents')
            .select('document_id')
            .eq('corporation_id', ctx.corporationId)
            .eq('contract_id', q.contractId!)
            .limit(1000),
        );
    ids = links.map((l) => l.document_id);
  }
  let query = ctx.supabase
    .from('documents')
    .select(DOCUMENT_COLUMNS, { count: 'exact' })
    .eq('corporation_id', ctx.corporationId)
    .eq('status', q.status);
  if (ids) query = query.in('id', ids.length ? ids : ['00000000-0000-0000-0000-000000000000']);
  if (q.type) query = query.eq('document_type', q.type);
  if (q.tag) query = query.contains('tags', [q.tag]);
  const pattern = searchPattern(q.q);
  if (pattern) query = query.or(`file_name.ilike.${pattern},description.ilike.${pattern}`);
  query = syncFilter(query, q);
  const page = await dbPage(
    syncOrder(query, q, (x) => x.order('created_at', { ascending: false })).range(
      q.offset,
      q.offset + q.limit - 1,
    ),
  );
  return json({
    items: page.data.map((r) => toApi(r)),
    ...syncMeta(q, page.count, page.data.length, startedAt),
  });
});

/**
 * Step 1 of an upload. The DATABASE creates the row and the storage path (a client can never choose a path); the server
 * then issues a signed upload URL for exactly that path. Step 2 (the browser uploads) and step 3 (finalize) follow.
 */
export const POST = withTenant(
  { capability: 'document.write', rate: RATES.upload, rateKey: 'upload' },
  async (request, ctx) => {
    const b = await parseJson(request, createDocumentSchema);
    await assertEntitlement(ctx.workspaceId, {
      kind: 'storage',
      addingBytes: Math.max(1, b.fileSize),
    });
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
