import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { parseJson } from '@/server/api/validate';
import { workflow } from '@/server/services/workflows';
import { z } from 'zod';
export const POST = withTenant({ capability: 'opening_balance.write' }, async (request, ctx) => {
  const b = await parseJson(request, z.object({ setId: z.uuid() }).strict());
  const entryId = await workflow<string>('post_opening_balances', {
    p_actor_user_id: ctx.userId,
    p_corporation_id: ctx.corporationId,
    p_set_id: b.setId,
  });
  return json({ entryId });
});
