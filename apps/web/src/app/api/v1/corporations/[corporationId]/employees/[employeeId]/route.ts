import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { idParam, parseJson } from '@/server/api/validate';
import { problems } from '@/server/api/problem';
import { toApi, toColumns } from '@/server/api/rows';

import { workflow } from '@/server/services/workflows';
import { rows, table } from '@/server/api/compensation';

import { employeeSchema } from '@northledger/validation';
export const GET = withTenant({ capability: 'payroll.read' }, async (_r, ctx, params) => {
  const id = idParam(params, 'employeeId');
  const e = (
    await rows(
      table(ctx, 'employees').select('*').eq('corporation_id', ctx.corporationId).eq('id', id),
    )
  )[0];
  if (!e) throw problems.notFound();
  const profiles = await rows(
    table(ctx, 'payroll_profiles')
      .select(
        'id, effective_from, effective_to, annual_salary::text, hourly_rate::text, ownership_percentage::text, ei_eligibility_status, ei_review_reason, ei_reviewed_at',
      )
      .eq('corporation_id', ctx.corporationId)
      .eq('employee_id', id)
      .order('effective_from', { ascending: false }),
  );
  const ytd = await rows(
    table(ctx, 'payroll_ytd')
      .select('*')
      .eq('corporation_id', ctx.corporationId)
      .eq('employee_id', id)
      .order('tax_year', { ascending: false }),
  );
  return json({
    ...toApi(e),
    profiles: profiles.map((p) => toApi(p)),
    ytd: ytd.map((y) => toApi(y)),
  });
});
export const PUT = withTenant({ capability: 'payroll.write' }, async (request, ctx, params) => {
  const id = idParam(params, 'employeeId');
  const body = await parseJson(request, employeeSchema);
  await workflow('save_employee', {
    p_actor_user_id: ctx.userId,
    p_corporation_id: ctx.corporationId,
    p_employee_id: id,
    p_payload: toColumns(body),
  });
  return json({ id });
});
