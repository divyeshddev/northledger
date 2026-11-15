import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { idParam, parseJson } from '@/server/api/validate';

import { workflow } from '@/server/services/workflows';

import { reversePayrollSchema } from '@northledger/validation';
export const POST = withTenant({ capability: 'payroll.write' }, async (request, ctx, params) => {
  const b = await parseJson(request, reversePayrollSchema);
  await workflow('reverse_payroll_run', {
    p_actor_user_id: ctx.userId,
    p_corporation_id: ctx.corporationId,
    p_run_id: idParam(params, 'runId'),
    p_reverse_date: b.reverseDate,
    p_reason: b.reason,
  });
  return json({ ok: true });
});
