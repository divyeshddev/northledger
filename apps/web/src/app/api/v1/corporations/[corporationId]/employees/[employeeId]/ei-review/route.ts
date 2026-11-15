import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { idParam, parseJson } from '@/server/api/validate';

import { workflow } from '@/server/services/workflows';

import { eiReviewSchema } from '@northledger/validation';
export const POST = withTenant({ capability: 'payroll.review' }, async (request, ctx, params) => {
  const id = idParam(params, 'employeeId');
  const b = await parseJson(request, eiReviewSchema);
  await workflow('review_employee_ei', {
    p_actor_user_id: ctx.userId,
    p_corporation_id: ctx.corporationId,
    p_employee_id: id,
    p_status: b.status,
    p_reason: b.reason,
  });
  return json({ ok: true });
});
