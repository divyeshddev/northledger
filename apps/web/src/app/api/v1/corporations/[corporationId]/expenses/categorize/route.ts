import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { parseJson } from '@/server/api/validate';
import { workflow } from '@/server/services/workflows';
import { bulkCategorizeSchema } from '@northledger/validation';

/**
 * Move draft expenses to another category in one step. The screen asks the person to confirm first; this endpoint
 * moves only drafts into a category with the same meal treatment and reports every expense it skipped and why.
 */
export const POST = withTenant({ capability: 'expense.write' }, async (request, ctx) => {
  const b = await parseJson(request, bulkCategorizeSchema);
  const result = await workflow<{ updated: string[]; skipped: { id: string; reason: string }[] }>(
    'bulk_categorize_expenses',
    {
      p_actor_user_id: ctx.userId,
      p_corporation_id: ctx.corporationId,
      p_category_id: b.categoryId,
      p_expense_ids: b.expenseIds,
    },
  );
  return json(result);
});
