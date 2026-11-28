import { updateTaskSchema } from '@northledger/validation';
import { dbCall } from '@/server/api/db';
import { withTenant } from '@/server/api/guards';
import { problems } from '@/server/api/problem';
import { json } from '@/server/api/respond';
import { TASK_COLUMNS } from '@/server/api/resources';
import { toApi, toColumns } from '@/server/api/rows';
import { idParam, parseJson } from '@/server/api/validate';

export const GET = withTenant({ capability: 'task.read' }, async (_request, ctx, params) => {
  const row = await dbCall(
    ctx.supabase
      .from('tasks')
      .select(TASK_COLUMNS)
      .eq('corporation_id', ctx.corporationId)
      .eq('id', idParam(params, 'taskId'))
      .maybeSingle(),
  );
  if (!row) throw problems.notFound();
  return json(toApi(row));
});

/** Done, reopened and cancelled are status changes here; a task is never deleted. */
export const PATCH = withTenant({ capability: 'task.write' }, async (request, ctx, params) => {
  const body = await parseJson(request, updateTaskSchema);
  const row = await dbCall(
    ctx.supabase
      .from('tasks')
      .update(toColumns(body) as never)
      .eq('corporation_id', ctx.corporationId)
      .eq('id', idParam(params, 'taskId'))
      .select(TASK_COLUMNS)
      .maybeSingle(),
  );
  if (!row) throw problems.notFound();
  return json(toApi(row));
});
