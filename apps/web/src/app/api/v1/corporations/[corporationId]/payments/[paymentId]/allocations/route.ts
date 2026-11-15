import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { dbCall, dbPage } from '@/server/api/db';
import { idParam, parseJson, parseQuery } from '@/server/api/validate';
import { problems } from '@/server/api/problem';
import { toApi } from '@/server/api/rows';
import { workflow } from '@/server/services/workflows';
import { allocatePaymentSchema } from '@northledger/validation';
export const POST = withTenant({ capability: 'invoice.write' }, async (request, ctx, params) => {
  const id = idParam(params, 'paymentId');
  const b = await parseJson(request, allocatePaymentSchema);
  const allocId = await workflow<string>('allocate_payment', { p_actor_user_id: ctx.userId, p_corporation_id: ctx.corporationId, p_payment_id: id, p_invoice_id: b.invoiceId, p_amount: b.amount, p_allocated_on: b.allocatedOn, p_client_request_id: b.clientRequestId });
  return json({ id: allocId }, { status: 201 });
});
