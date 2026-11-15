import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { dbCall } from '@/server/api/db';
import { parseJson } from '@/server/api/validate';
import { toApi } from '@/server/api/rows';
import { workflow } from '@/server/services/workflows';
import { categorySchema } from '@northledger/validation';
export const GET = withTenant({ capability: 'expense.read' }, async (_r, ctx) => {
  const rows = await dbCall(
    ctx.supabase
      .from('expense_categories')
      .select(
        'id, name, group_name, ledger_account_id, is_meal, default_classification, is_system, status',
      )
      .eq('corporation_id', ctx.corporationId)
      .order('group_name')
      .order('name'),
  );
  return json({ items: (rows ?? []).map((r) => toApi(r)) });
});
export const POST = withTenant({ capability: 'expense.write' }, async (request, ctx) => {
  const b = await parseJson(request, categorySchema);
  const id = await workflow<string>('save_expense_category', {
    p_actor_user_id: ctx.userId,
    p_corporation_id: ctx.corporationId,
    p_category_id: null,
    p_name: b.name,
    p_group_name: b.groupName,
    p_ledger_account_id: b.ledgerAccountId,
    p_is_meal: b.isMeal,
    p_default_classification: b.defaultClassification,
    p_status: b.status,
  });
  return json({ id }, { status: 201 });
});
