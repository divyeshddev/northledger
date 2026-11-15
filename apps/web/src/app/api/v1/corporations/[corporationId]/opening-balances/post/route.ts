import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { dbCall } from '@/server/api/db';
import { idParam, parseJson, parseQuery } from '@/server/api/validate';
import { problems } from '@/server/api/problem';
import { toApi } from '@/server/api/rows';
import { workflow } from '@/server/services/workflows';
import { z } from 'zod';
export const POST = withTenant({ capability: 'opening_balance.write' }, async (request, ctx) => {
  const b = await parseJson(request, z.object({ setId: z.uuid() }).strict());
  const entryId = await workflow<string>('post_opening_balances', { p_actor_user_id: ctx.userId, p_corporation_id: ctx.corporationId, p_set_id: b.setId });
  return json({ entryId });
});
