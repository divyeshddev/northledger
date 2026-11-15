import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { idParam, parseJson } from '@/server/api/validate';
import { workflow } from '@/server/services/workflows';
import { reviewExpenseSchema } from '@northledger/validation';
export const POST = withTenant({ capability: 'expense.review' }, async (request, ctx, params) => {
  const id = idParam(params, 'expenseId');
  const b = await parseJson(request, reviewExpenseSchema);
  await workflow('review_expense', {
    p_actor_user_id: ctx.userId,
    p_corporation_id: ctx.corporationId,
    p_expense_id: id,
    p_review_status: b.reviewStatus,
  });
  return json({ id });
});
