import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { parseJson, parseQuery } from '@/server/api/validate';

import { toApi, toColumns } from '@/server/api/rows';

import { workflow } from '@/server/services/workflows';
import { rows, table } from '@/server/api/compensation';
import { z } from 'zod';
import { payrollRunSchema } from '@northledger/validation';
export const GET = withTenant({ capability: 'payroll.read' }, async (request, ctx) => {
  const q = parseQuery(
    request,
    z.object({
      taxYear: z.coerce.number().int().optional(),
      status: z.enum(['draft', 'reviewed', 'approved', 'paid', 'reversed']).optional(),
    }),
  );
  let query = table(ctx, 'payroll_runs')
    .select(
      'id, pay_period_start, pay_period_end, payment_date, tax_year, status, notes, paid_on, settlement_method, paid_bank_account_id, reversed_on, reverse_reason, reviewed_at, approved_at, row_version, created_at',
    )
    .eq('corporation_id', ctx.corporationId);
  if (q.taxYear) query = query.eq('tax_year', q.taxYear);
  if (q.status) query = query.eq('status', q.status);
  const runs = await rows(query.order('payment_date', { ascending: false }).limit(200));
  const totals = await rows(
    table(ctx, 'payroll_run_totals').select('*').eq('corporation_id', ctx.corporationId),
  );
  const byId = new Map(totals.map((t) => [String(t.payroll_run_id), t]));
  return json({
    items: runs.map((r) => ({
      ...toApi(r),
      totals: byId.get(String(r.id)) ? toApi(byId.get(String(r.id))!) : null,
    })),
  });
});
export const POST = withTenant({ capability: 'payroll.write' }, async (request, ctx) => {
  const body = await parseJson(request, payrollRunSchema);
  const { items, ...head } = body;
  const id = await workflow<string>('save_payroll_run', {
    p_actor_user_id: ctx.userId,
    p_corporation_id: ctx.corporationId,
    p_run_id: null,
    p_payload: { ...toColumns(head), items: items.map((i) => toColumns(i)) },
  });
  return json({ id }, { status: 201 });
});
