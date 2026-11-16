import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { idParam, parseJson } from '@/server/api/validate';

import { toColumns } from '@/server/api/rows';

import { workflow } from '@/server/services/workflows';

import { payrollProfileSchema } from '@northledger/validation';
export const POST = withTenant({ capability: 'payroll.write' }, async (request, ctx, params) => {
  const id = idParam(params, 'employeeId');
  const body = await parseJson(request, payrollProfileSchema);
  const profileId = await workflow<string>('save_payroll_profile', {
    p_actor_user_id: ctx.userId,
    p_corporation_id: ctx.corporationId,
    p_employee_id: id,
    p_payload: toColumns(body),
  });
  return json({ id: profileId }, { status: 201 });
});
