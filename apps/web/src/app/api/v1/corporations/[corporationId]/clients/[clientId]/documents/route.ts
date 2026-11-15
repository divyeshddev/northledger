import { linkDocumentSchema } from '@northledger/validation';
import { dbCall } from '@/server/api/db';
import { withTenant } from '@/server/api/guards';
import { linkedDocuments } from '@/server/api/linked';
import { json } from '@/server/api/respond';
import { idParam, parseJson } from '@/server/api/validate';

export const GET = withTenant({ capability: 'client.read' }, async (_request, ctx, params) =>
  json({
    items: await linkedDocuments(
      ctx.supabase,
      ctx.corporationId,
      'client',
      idParam(params, 'clientId'),
    ),
  }),
);

export const POST = withTenant({ capability: 'document.write' }, async (request, ctx, params) => {
  const body = await parseJson(request, linkDocumentSchema);
  await dbCall(
    ctx.supabase.from('client_documents').insert({
      corporation_id: ctx.corporationId,
      client_id: idParam(params, 'clientId'),
      document_id: body.documentId,
    } as never),
    { conflict: 'That document is already linked to this client.' },
  );
  return json({ ok: true }, { status: 201 });
});
