import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { dbCall } from '@/server/api/db';
import { idParam, parseJson } from '@/server/api/validate';
import { problems } from '@/server/api/problem';
import { toApi } from '@/server/api/rows';
import { workflow } from '@/server/services/workflows';
import { expenseSchema } from '@northledger/validation';
import { buildExpensePayload } from '@/server/api/financial';

export const GET = withTenant({ capability: 'expense.read' }, async (_r, ctx, params) => {
  const id = idParam(params, 'expenseId');
  const e = await dbCall(
    ctx.supabase
      .from('expense_overview' as never)
      .select('*')
      .eq('corporation_id', ctx.corporationId)
      .eq('id', id)
      .maybeSingle() as never,
  );
  if (!e) throw problems.notFound();
  const docs = await dbCall(
    ctx.supabase
      .from('expense_documents')
      .select('document_id, created_at')
      .eq('corporation_id', ctx.corporationId)
      .eq('expense_id', id),
  );
  const pays = await dbCall(
    ctx.supabase
      .from('expense_payments')
      .select('id, payment_date, amount::text, reference, bank_account_id')
      .eq('corporation_id', ctx.corporationId)
      .eq('expense_id', id)
      .order('payment_date'),
  );
  return json({
    ...toApi(e as unknown as Record<string, unknown>),
    receipts: (docs ?? []).map((d) => toApi(d)),
    payments: (pays ?? []).map((p) => toApi(p)),
  });
});
export const PUT = withTenant({ capability: 'expense.write' }, async (request, ctx, params) => {
  const id = idParam(params, 'expenseId');
  const body = await parseJson(request, expenseSchema);
  const payload = await buildExpensePayload(ctx, body);
  await workflow('save_expense_draft', {
    p_actor_user_id: ctx.userId,
    p_corporation_id: ctx.corporationId,
    p_expense_id: id,
    p_payload: payload,
  });
  return json({ id });
});
export const DELETE = withTenant({ capability: 'expense.write' }, async (_r, ctx, params) => {
  const id = idParam(params, 'expenseId');
  await workflow('delete_expense_draft', {
    p_actor_user_id: ctx.userId,
    p_corporation_id: ctx.corporationId,
    p_expense_id: id,
  });
  return json({ id });
});
