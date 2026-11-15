import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { dbCall, dbPage } from '@/server/api/db';
import { idParam, parseJson, parseQuery } from '@/server/api/validate';
import { problems } from '@/server/api/problem';
import { toApi } from '@/server/api/rows';
import { workflow } from '@/server/services/workflows';
import { applyCreditSchema } from '@northledger/validation';
export const POST = withTenant({ capability: 'invoice.void' }, async (request, ctx, params) => {
  const id = idParam(params, 'creditNoteId');
  const b = await parseJson(request, applyCreditSchema);
  const appId = await workflow<string>('apply_credit_note', { p_actor_user_id: ctx.userId, p_corporation_id: ctx.corporationId, p_credit_note_id: id, p_invoice_id: b.invoiceId, p_amount: b.amount, p_applied_on: b.allocatedOn, p_client_request_id: b.clientRequestId });
  return json({ id: appId }, { status: 201 });
});
