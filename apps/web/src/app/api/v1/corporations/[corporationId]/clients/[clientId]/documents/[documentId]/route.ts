import { dbCall } from '@/server/api/db';
import { withTenant } from '@/server/api/guards';
import { problems } from '@/server/api/problem';
import { json } from '@/server/api/respond';
import { idParam } from '@/server/api/validate';

/** Unlinks the document from the client. The document itself is untouched. */
export const DELETE = withTenant(
  { capability: 'document.write' },
  async (_request, ctx, params) => {
    const rows = await dbCall(
      ctx.supabase
        .from('client_documents')
        .delete()
        .eq('corporation_id', ctx.corporationId)
        .eq('client_id', idParam(params, 'clientId'))
        .eq('document_id', idParam(params, 'documentId'))
        .select('id'),
    );
    if (rows.length === 0) throw problems.notFound();
    return json({ ok: true });
  },
);
