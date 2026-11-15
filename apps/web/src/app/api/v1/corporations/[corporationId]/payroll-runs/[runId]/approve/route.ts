import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { idParam, parseJson } from '@/server/api/validate';
import { problems } from '@/server/api/problem';

import { postingLines } from '@/server/api/financial';
import { workflow } from '@/server/services/workflows';
import { ITEM_COLUMNS, itemFromRow, rows, table } from '@/server/api/compensation';

import { approvePayrollSchema } from '@northledger/validation';
import { buildPayrollApprove } from '@northledger/domain/compensation';
/** The posting lines come from the stored items, never from the client. */
export const POST = withTenant({ capability: 'payroll.write' }, async (request, ctx, params) => {
  const id = idParam(params, 'runId');
  const b = await parseJson(request, approvePayrollSchema);
  const items = (
    await rows(
      table(ctx, 'payroll_run_items')
        .select(ITEM_COLUMNS)
        .eq('corporation_id', ctx.corporationId)
        .eq('payroll_run_id', id),
    )
  ).map(itemFromRow);
  if (items.length === 0) throw problems.notFound();
  const entry = await workflow<string>('approve_payroll_run', {
    p_actor_user_id: ctx.userId,
    p_corporation_id: ctx.corporationId,
    p_run_id: id,
    p_expected_row_version: b.expectedRowVersion ?? null,
    p_lines: postingLines(() => buildPayrollApprove(items)),
  });
  return json({ entryId: entry });
});
