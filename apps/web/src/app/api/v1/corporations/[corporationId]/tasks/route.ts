import { createTaskSchema, taskListQuery } from '@northledger/validation';
import { dbCall, dbPage } from '@/server/api/db';
import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { TASK_COLUMNS } from '@/server/api/resources';
import { toApi, toColumns } from '@/server/api/rows';
import { parseJson, parseQuery } from '@/server/api/validate';

/** Tasks for the list and agenda views: `from` and `to` bound the due date; tasks with no due date are listed last. */
export const GET = withTenant({ capability: 'task.read' }, async (request, ctx) => {
  const q = parseQuery(request, taskListQuery);
  let query = ctx.supabase
    .from('tasks')
    .select(TASK_COLUMNS, { count: 'exact' })
    .eq('corporation_id', ctx.corporationId);
  if (q.status === 'active') query = query.in('status', ['open', 'in_progress']);
  else if (q.status !== 'all') query = query.eq('status', q.status);
  if (q.assignedTo) query = query.eq('assigned_to', q.assignedTo);
  if (q.clientId) query = query.eq('client_id', q.clientId);
  if (q.contractId) query = query.eq('contract_id', q.contractId);
  if (q.from) query = query.gte('due_date', q.from);
  if (q.to) query = query.lte('due_date', q.to);
  const page = await dbPage(
    query
      .order('due_date', { ascending: true, nullsFirst: false })
      .order('created_at', { ascending: true })
      .range(q.offset, q.offset + q.limit - 1),
  );
  return json({ items: page.data.map((r) => toApi(r)), total: page.count });
});

export const POST = withTenant({ capability: 'task.write' }, async (request, ctx) => {
  const body = await parseJson(request, createTaskSchema);
  const row = await dbCall(
    ctx.supabase
      .from('tasks')
      .insert({ corporation_id: ctx.corporationId, ...toColumns(body) } as never)
      .select(TASK_COLUMNS)
      .single(),
  );
  return json(toApi(row), { status: 201 });
});
