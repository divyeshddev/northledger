import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { parseJson, parseQuery } from '@/server/api/validate';
import { syncFilter, syncMeta, syncOrder, syncStart } from '@/server/api/sync';
import { problems } from '@/server/api/problem';
import { toApi } from '@/server/api/rows';
import { workflow } from '@/server/services/workflows';
import { z } from 'zod';
import { expenseSchema, updatedSince } from '@northledger/validation';
import { buildExpensePayload } from '@/server/api/financial';

const listQuery = z.object({
  status: z.enum(['draft', 'posted', 'void']).optional(),
  categoryId: z.uuid().optional(),
  updatedSince: updatedSince,
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});
export const GET = withTenant({ capability: 'expense.read' }, async (request, ctx) => {
  const q = parseQuery(request, listQuery);
  const startedAt = syncStart();
  let query = ctx.supabase
    .from('expense_overview' as never)
    .select('*', { count: 'exact' })
    .eq('corporation_id', ctx.corporationId);
  if (q.status) query = query.eq('status', q.status);
  if (q.categoryId) query = query.eq('category_id', q.categoryId);
  query = syncFilter(query, q);
  const res = (await syncOrder(query, q, (x) =>
    x.order('expense_date', { ascending: false }),
  ).range(q.offset, q.offset + q.limit - 1)) as unknown as {
    data: Record<string, unknown>[] | null;
    count: number | null;
    error: { code?: string } | null;
  };
  if (res.error) throw problems.internal();
  return json({
    items: (res.data ?? []).map((r) => toApi(r)),
    ...syncMeta(q, res.count ?? 0, (res.data ?? []).length, startedAt),
  });
});
export const POST = withTenant({ capability: 'expense.write' }, async (request, ctx) => {
  const body = await parseJson(request, expenseSchema);
  const payload = await buildExpensePayload(ctx, body);
  const id = await workflow<string>('save_expense_draft', {
    p_actor_user_id: ctx.userId,
    p_corporation_id: ctx.corporationId,
    p_expense_id: null,
    p_payload: payload,
  });
  return json({ id }, { status: 201 });
});
