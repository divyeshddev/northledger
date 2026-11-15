import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { parseJson } from '@/server/api/validate';

import { workflow } from '@/server/services/workflows';

import { generatePeriodsSchema } from '@northledger/validation';
export const POST = withTenant({ capability: 'gst.prepare' }, async (request, ctx) => {
  const b = await parseJson(request, generatePeriodsSchema);
  const through = b.through ?? new Date().toISOString().slice(0, 10);
  const created = await workflow<number>('generate_gst_hst_periods', {
    p_actor_user_id: ctx.userId,
    p_corporation_id: ctx.corporationId,
    p_through: through,
  });
  return json({ created });
});
