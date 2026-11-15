import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { parseJson } from '@/server/api/validate';
import { postingLines } from '@/server/api/financial';
import { workflow } from '@/server/services/workflows';
import { buildOtherIncome } from '@northledger/domain/accounting';
import { otherIncomeSchema } from '@northledger/validation';

export const POST = withTenant({ capability: 'invoice.write' }, async (request, ctx) => {
  const b = await parseJson(request, otherIncomeSchema);
  const id = await workflow<string>('record_other_income', {
    p_actor_user_id: ctx.userId,
    p_corporation_id: ctx.corporationId,
    p_lines: postingLines(() =>
      buildOtherIncome({
        bankAccountId: b.bankAccountId,
        amount: b.amount,
        taxAmount: b.taxAmount,
      }),
    ),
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
