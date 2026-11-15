import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { idParam, parseQuery } from '@/server/api/validate';

import { toApi } from '@/server/api/rows';

import { workflow } from '@/server/services/workflows';

import { z } from 'zod';
export const GET = withTenant({ capability: 'gst.read' }, async (request, ctx, params) => {
  const q = parseQuery(
    request,
    z.object({
      kind: z.enum(['collected', 'itc', 'sales']),
      limit: z.coerce.number().int().min(1).max(500).default(200),
    }),
  );
  const lines = await workflow<Record<string, unknown>[]>('gst_hst_period_lines', {
    p_actor_user_id: ctx.userId,
    p_corporation_id: ctx.corporationId,
    p_period_id: idParam(params, 'periodId'),
    p_kind: q.kind,
    p_limit: q.limit,
  });
  return json({ items: lines.map((l) => toApi(l)) });
});
