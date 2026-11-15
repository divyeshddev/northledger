import { updateDocumentSchema } from '@northledger/validation';
import { dbCall } from '@/server/api/db';
import { withTenant } from '@/server/api/guards';
import { problems } from '@/server/api/problem';
import { json } from '@/server/api/respond';
import { DOCUMENT_COLUMNS } from '@/server/api/resources';
import { toApi, toColumns } from '@/server/api/rows';
import { idParam, parseJson } from '@/server/api/validate';

export const GET = withTenant({ capability: 'document.read' }, async (_request, ctx, params) => {
  const id = idParam(params, 'documentId');
  const doc = await dbCall(
    ctx.supabase
      .from('documents')
      .select(DOCUMENT_COLUMNS)
      .eq('corporation_id', ctx.corporationId)
      .eq('id', id)
      .in('status', ['available', 'archived'])
      .maybeSingle(),
  );
  if (!doc) throw problems.notFound();
  const [clients, contracts] = await Promise.all([
    dbCall(
      ctx.supabase
        .from('client_documents')
        .select('client:clients(id, name)')
        .eq('corporation_id', ctx.corporationId)
        .eq('document_id', id),
    ),
    dbCall(
      ctx.supabase
        .from('contract_documents')
        .select('contract:contracts(id, contract_number, title)')
        .eq('corporation_id', ctx.corporationId)
        .eq('document_id', id),
    ),
  ]);
  return json({
    ...toApi(doc),
    clients: clients.flatMap((c) => (c.client ? [toApi(c.client)] : [])),
    contracts: contracts.flatMap((c) => (c.contract ? [toApi(c.contract)] : [])),
  });
});

/** Rename, retype, tag, describe, mark sensitive, archive or restore. Status and storage fields cannot be edited. */
export const PATCH = withTenant({ capability: 'document.write' }, async (request, ctx, params) => {
  const body = await parseJson(request, updateDocumentSchema);
  await dbCall(
    ctx.supabase.rpc('update_document', {
      p_corporation_id: ctx.corporationId,
      p_document_id: idParam(params, 'documentId'),
      p_patch: toColumns(body) as never,
    }),
  );
  return json({ ok: true });
});
