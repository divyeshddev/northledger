import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { dbCall } from '@/server/api/db';
import { idParam, parseJson, parseQuery } from '@/server/api/validate';
import { problems } from '@/server/api/problem';
import { toApi } from '@/server/api/rows';
import { workflow } from '@/server/services/workflows';
import { payExpenseSchema } from '@northledger/validation';
export const POST = withTenant({ capability: 'expense.write' }, async (request, ctx, params) => {
  const id = idParam(params, 'expenseId');
  const b = await parseJson(request, payExpenseSchema);
  const payId = await workflow<string>('pay_expense', { p_actor_user_id: ctx.userId, p_corporation_id: ctx.corporationId, p_expense_id: id, p_bank_account_id: b.bankAccountId, p_payment_date: b.paymentDate, p_amount: b.amount, p_reference: b.reference ?? null, p_client_request_id: b.clientRequestId });
  return json({ id: payId }, { status: 201 });
});
