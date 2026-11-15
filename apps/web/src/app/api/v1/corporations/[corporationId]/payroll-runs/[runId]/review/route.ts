import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { idParam } from '@/server/api/validate';

import { workflow } from '@/server/services/workflows';

export const POST = withTenant({ capability: 'payroll.review' }, async (_r, ctx, params) => {
  await workflow('review_payroll_run', {
    p_actor_user_id: ctx.userId,
    p_corporation_id: ctx.corporationId,
    p_run_id: idParam(params, 'runId'),
  });
  return json({ ok: true });
});
