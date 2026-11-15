import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { idParam, parseJson } from '@/server/api/validate';
import { postingLines } from '@/server/api/financial';
import { workflow } from '@/server/services/workflows';
import { buildCreditApplication } from '@northledger/domain/accounting';
import { applyCreditSchema } from '@northledger/validation';

export const POST = withTenant({ capability: 'invoice.void' }, async (request, ctx, params) => {
  const id = idParam(params, 'creditNoteId');
  const b = await parseJson(request, applyCreditSchema);
  const appId = await workflow<string>('apply_credit_note', {
    p_actor_user_id: ctx.userId,
    p_corporation_id: ctx.corporationId,
    p_credit_note_id: id,
    p_invoice_id: b.invoiceId,
    p_amount: b.amount,
    p_applied_on: b.allocatedOn,
    p_client_request_id: b.clientRequestId,
    p_lines: postingLines(() => buildCreditApplication(b.amount)),
  });
  return json({ id: appId }, { status: 201 });
});
