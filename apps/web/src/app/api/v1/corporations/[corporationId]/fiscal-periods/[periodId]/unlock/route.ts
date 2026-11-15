import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { idParam, parseJson } from '@/server/api/validate';

import { workflow } from '@/server/services/workflows';

import { unlockPeriodSchema } from '@northledger/validation';
/** Unlocking never un-files a GST/HST return: tax effects of a correction are reported in the next open period. */
export const POST = withTenant({ capability: 'period.unlock' }, async (request, ctx, params) => {
  const b = await parseJson(request, unlockPeriodSchema);
  const event = await workflow<string>('unlock_period', {
    p_actor_user_id: ctx.userId,
    p_corporation_id: ctx.corporationId,
    p_period_id: idParam(params, 'periodId'),
    p_reason: b.reason,
  });
  return json({ eventId: event });
});
