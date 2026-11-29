import { withUser } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { requireStaff } from '@/server/api/staff';
import { toApi } from '@/server/api/rows';
import { workflow } from '@/server/services/workflows';

/** Platform staff: the most recent scheduled-job runs (name, times, outcome, rows affected, error text). No tenant data. */
export const GET = withUser({ rateKey: 'admin' }, async (_request, ctx) => {
  await requireStaff(ctx);
  const rows = await workflow<Record<string, unknown>[]>('admin_job_runs', {
    p_staff_user_id: ctx.userId,
    p_limit: 50,
  });
  return json({ items: rows.map((r) => toApi(r)) });
});
