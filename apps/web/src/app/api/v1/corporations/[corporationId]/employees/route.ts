import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { parseJson, parseQuery } from '@/server/api/validate';

import { toApi, toColumns } from '@/server/api/rows';

import { workflow } from '@/server/services/workflows';
import { rows, table } from '@/server/api/compensation';
import { z } from 'zod';
import { employeeSchema } from '@northledger/validation';
export const GET = withTenant({ capability: 'payroll.read' }, async (request, ctx) => {
  const q = parseQuery(request, z.object({ status: z.enum(['active', 'archived']).optional() }));
  let query = table(ctx, 'employees')
    .select(
      'id, full_name, email, employment_type, role_title, province_of_employment, pay_frequency, compensation_arrangement, start_date, end_date, shareholder_id, status, notes, created_at',
    )
    .eq('corporation_id', ctx.corporationId);
  if (q.status) query = query.eq('status', q.status);
  return json({ items: (await rows(query.order('full_name'))).map((r) => toApi(r)) });
});
export const POST = withTenant({ capability: 'payroll.write' }, async (request, ctx) => {
  const body = await parseJson(request, employeeSchema);
  const id = await workflow<string>('save_employee', {
    p_actor_user_id: ctx.userId,
    p_corporation_id: ctx.corporationId,
    p_employee_id: null,
    p_payload: toColumns(body),
  });
  return json({ id }, { status: 201 });
});
