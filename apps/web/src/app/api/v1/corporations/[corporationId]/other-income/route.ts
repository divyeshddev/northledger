import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { parseJson } from '@/server/api/validate';
import { workflow } from '@/server/services/workflows';
import { otherIncomeSchema } from '@northledger/validation';
export const POST = withTenant({ capability: 'invoice.write' }, async (request, ctx) => {
  const b = await parseJson(request, otherIncomeSchema);
  const id = await workflow<string>('record_other_income', {
    p_actor_user_id: ctx.userId,
    p_corporation_id: ctx.corporationId,
    p_payload: {
      received_date: b.receivedDate,
      bank_account_id: b.bankAccountId,
      description: b.description,
      amount: b.amount,
      tax_amount: b.taxAmount,
      client_request_id: b.clientRequestId,
    },
  });
  return json({ id }, { status: 201 });
});
