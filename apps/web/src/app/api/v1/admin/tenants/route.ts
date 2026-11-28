import { pageQuery } from '@northledger/validation';
import { withUser } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { requireStaff } from '@/server/api/staff';
import { toApi } from '@/server/api/rows';
import { parseQuery } from '@/server/api/validate';
import { workflow } from '@/server/services/workflows';

/** Platform staff: the tenant list (workspace name, state, plan, counts). Metadata only; no business data. */
export const GET = withUser({ rateKey: 'admin' }, async (request, ctx) => {
  await requireStaff(ctx);
  const q = parseQuery(request, pageQuery);
  const rows = await workflow<Record<string, unknown>[]>('admin_tenants', {
    p_staff_user_id: ctx.userId,
    p_limit: q.limit,
    p_offset: q.offset,
  });
  return json({ items: rows.map((r) => toApi(r)) });
});
