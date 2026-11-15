import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { dbCall } from '@/server/api/db';
import { idParam, parseJson } from '@/server/api/validate';
import { problems } from '@/server/api/problem';
import { toApi } from '@/server/api/rows';
import { workflow } from '@/server/services/workflows';
import { creditNoteDraftSchema } from '@northledger/validation';
import { buildCreditNotePayload } from '@/server/api/financial';

export const GET = withTenant({ capability: 'invoice.read' }, async (_r, ctx, params) => {
  const id = idParam(params, 'creditNoteId');
  const cn = await dbCall(
    ctx.supabase
      .from('credit_notes')
      .select(
        'id, invoice_id, client_id, credit_note_number, status, issue_date, reason, subtotal::text, tax_total::text, total::text, row_version',
      )
      .eq('corporation_id', ctx.corporationId)
      .eq('id', id)
      .maybeSingle(),
  );
  if (!cn) throw problems.notFound();
  const lines = await dbCall(
    ctx.supabase
      .from('credit_note_lines')
      .select(
        'line_no, description, quantity::text, unit_price::text, line_total::text, tax_code, tax_rate::text, tax_amount::text',
      )
      .eq('corporation_id', ctx.corporationId)
      .eq('credit_note_id', id)
      .order('line_no'),
  );
  return json({ ...toApi(cn), lines: (lines ?? []).map((l) => toApi(l)) });
});
export const PUT = withTenant({ capability: 'invoice.void' }, async (request, ctx, params) => {
  const id = idParam(params, 'creditNoteId');
  const body = await parseJson(request, creditNoteDraftSchema);
  const payload = await buildCreditNotePayload(ctx, body as never);
  await workflow('save_credit_note_draft', {
    p_actor_user_id: ctx.userId,
    p_corporation_id: ctx.corporationId,
    p_credit_note_id: id,
    p_payload: payload,
  });
  return json({ id });
});
