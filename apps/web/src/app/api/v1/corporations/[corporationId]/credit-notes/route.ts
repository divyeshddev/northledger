import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { dbCall } from '@/server/api/db';
import { parseJson, parseQuery } from '@/server/api/validate';
import { toApi } from '@/server/api/rows';
import { workflow } from '@/server/services/workflows';
import { z } from 'zod';
import { creditNoteDraftSchema } from '@northledger/validation';
import { buildCreditNotePayload } from '@/server/api/financial';

export const GET = withTenant({ capability: 'invoice.read' }, async (request, ctx) => {
  const q = parseQuery(request, z.object({ invoiceId: z.uuid().optional() }));
  let query = ctx.supabase
    .from('credit_notes')
    .select(
      'id, invoice_id, client_id, credit_note_number, status, issue_date, reason, subtotal::text, tax_total::text, total::text, row_version, created_at',
    )
    .eq('corporation_id', ctx.corporationId);
  if (q.invoiceId) query = query.eq('invoice_id', q.invoiceId);
  const rows = await dbCall(query.order('created_at', { ascending: false }).limit(200));
  const un = await dbCall(
    ctx.supabase
      .from('credit_note_unapplied')
      .select('credit_note_id, unapplied::text')
      .eq('corporation_id', ctx.corporationId),
  );
  const map = new Map((un ?? []).map((u) => [u.credit_note_id, String(u.unapplied)]));
  return json({
    items: (rows ?? []).map((r) => ({ ...toApi(r), unapplied: map.get(r.id) ?? '0.00' })),
  });
});
export const POST = withTenant({ capability: 'invoice.void' }, async (request, ctx) => {
  const body = await parseJson(request, creditNoteDraftSchema);
  const payload = await buildCreditNotePayload(ctx, body as never);
  const id = await workflow<string>('save_credit_note_draft', {
    p_actor_user_id: ctx.userId,
    p_corporation_id: ctx.corporationId,
    p_credit_note_id: null,
    p_payload: payload,
  });
  return json({ id }, { status: 201 });
});
