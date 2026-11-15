import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { idParam, parseJson } from '@/server/api/validate';
import { workflow } from '@/server/services/workflows';
import { categorySchema } from '@northledger/validation';
export const PUT = withTenant({ capability: 'expense.write' }, async (request, ctx, params) => {
  const id = idParam(params, 'categoryId');
  const b = await parseJson(request, categorySchema);
  await workflow('save_expense_category', {
    p_actor_user_id: ctx.userId,
    p_corporation_id: ctx.corporationId,
    p_category_id: id,
    p_name: b.name,
    p_group_name: b.groupName,
    p_ledger_account_id: b.ledgerAccountId,
    p_is_meal: b.isMeal,
    p_default_classification: b.defaultClassification,
    p_status: b.status,
  });
  return json({ id });
});
