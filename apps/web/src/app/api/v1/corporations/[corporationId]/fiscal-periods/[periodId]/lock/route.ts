import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { idParam, parseJson } from '@/server/api/validate';

import { workflow } from '@/server/services/workflows';
import { rows, table } from '@/server/api/compensation';

import { lockPeriodSchema } from '@northledger/validation';
export const POST = withTenant({ capability: 'period.lock' }, async (request, ctx, params) => {
  const b = await parseJson(request, lockPeriodSchema);
  const id = idParam(params, 'periodId');
  const relock =
    (
      await rows(
        table(ctx, 'period_lock_history')
          .select('id')
          .eq('corporation_id', ctx.corporationId)
          .eq('fiscal_period_id', id)
          .eq('action', 'unlock')
          .limit(1),
      )
    ).length > 0;
  const event = await workflow<string>(relock ? 'relock_period' : 'lock_period', {
    p_actor_user_id: ctx.userId,
    p_corporation_id: ctx.corporationId,
    p_period_id: id,
    p_reason: b.reason ?? null,
  });
  return json({ eventId: event });
});
