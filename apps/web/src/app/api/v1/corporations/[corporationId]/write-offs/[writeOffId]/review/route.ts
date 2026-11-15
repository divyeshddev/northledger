import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { idParam } from '@/server/api/validate';
import { workflow } from '@/server/services/workflows';

/** The accountant marks a write-off reviewed (clears "review required"). */
export const POST = withTenant({ capability: 'expense.review' }, async (_request, ctx, params) => {
  const id = idParam(params, 'writeOffId');
  await workflow('review_write_off', {
    p_actor_user_id: ctx.userId,
    p_corporation_id: ctx.corporationId,
    p_write_off_id: id,
  });
  return json({ id, reviewStatus: 'reviewed' });
});
