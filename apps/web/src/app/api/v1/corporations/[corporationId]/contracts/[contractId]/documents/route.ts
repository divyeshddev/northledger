import { linkDocumentSchema } from '@northledger/validation';
import { dbCall } from '@/server/api/db';
import { withTenant } from '@/server/api/guards';
import { linkedDocuments } from '@/server/api/linked';
import { json } from '@/server/api/respond';
import { idParam, parseJson } from '@/server/api/validate';

export const GET = withTenant({ capability: 'contract.read' }, async (_request, ctx, params) =>
  json({
    items: await linkedDocuments(
      ctx.supabase,
      ctx.corporationId,
      'contract',
      idParam(params, 'contractId'),
    ),
  }),
);

export const POST = withTenant({ capability: 'document.write' }, async (request, ctx, params) => {
  const body = await parseJson(request, linkDocumentSchema);
  await dbCall(
    ctx.supabase.from('contract_documents').insert({
      corporation_id: ctx.corporationId,
      contract_id: idParam(params, 'contractId'),
      document_id: body.documentId,
    } as never),
    { conflict: 'That document is already linked to this contract.' },
  );
  return json({ ok: true }, { status: 201 });
});
