import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { idParam, parseJson } from '@/server/api/validate';
import { postingLines } from '@/server/api/financial';
import { workflow } from '@/server/services/workflows';
import { buildWriteOff } from '@northledger/domain/accounting';
import { writeOffSchema } from '@northledger/validation';

/** R5: writes off (part of) the balance as a bad debt. Always flagged for the accountant; no GST/HST adjustment is computed. */
export const POST = withTenant({ capability: 'invoice.void' }, async (request, ctx, params) => {
  const id = idParam(params, 'invoiceId');
  const b = await parseJson(request, writeOffSchema);
  const writeOffId = await workflow<string>('write_off_invoice', {
    p_actor_user_id: ctx.userId,
    p_corporation_id: ctx.corporationId,
    p_invoice_id: id,
    p_amount: b.amount,
    p_date: b.writtenOffOn,
    p_reason: b.reason,
    p_client_request_id: b.clientRequestId,
    p_lines: postingLines(() => buildWriteOff(b.amount)),
  });
  return json({ id: writeOffId }, { status: 201 });
});
