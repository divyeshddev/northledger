import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { idParam, parseJson } from '@/server/api/validate';
import { workflow } from '@/server/services/workflows';
import { voidSchema } from '@northledger/validation';

/** Reverses the receipt and every later allocation of one payment. Refused when part of it was refunded. */
export const POST = withTenant({ capability: 'invoice.void' }, async (request, ctx, params) => {
  const id = idParam(params, 'paymentId');
  const body = await parseJson(request, voidSchema);
  const entryId = await workflow<string>('void_payment', {
    p_actor_user_id: ctx.userId,
    p_corporation_id: ctx.corporationId,
    p_payment_id: id,
    p_void_date: body.voidDate,
    p_reason: body.reason,
  });
  return json({ id, entryId });
});
