import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { idParam, parseJson } from '@/server/api/validate';
import { postingLines } from '@/server/api/financial';
import { workflow } from '@/server/services/workflows';
import { buildPaymentAllocation } from '@northledger/domain/accounting';
import { allocatePaymentSchema } from '@northledger/validation';

export const POST = withTenant({ capability: 'invoice.write' }, async (request, ctx, params) => {
  const id = idParam(params, 'paymentId');
  const b = await parseJson(request, allocatePaymentSchema);
  const allocId = await workflow<string>('allocate_payment', {
    p_actor_user_id: ctx.userId,
    p_corporation_id: ctx.corporationId,
    p_payment_id: id,
    p_invoice_id: b.invoiceId,
    p_amount: b.amount,
    p_allocated_on: b.allocatedOn,
    p_client_request_id: b.clientRequestId,
    p_lines: postingLines(() => buildPaymentAllocation(b.amount)),
  });
  return json({ id: allocId }, { status: 201 });
});
