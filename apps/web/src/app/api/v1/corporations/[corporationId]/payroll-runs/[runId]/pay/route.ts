import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { idParam, parseJson } from '@/server/api/validate';
import { problems } from '@/server/api/problem';

import { postingLines } from '@/server/api/financial';
import { workflow } from '@/server/services/workflows';
import { ITEM_COLUMNS, itemFromRow, rows, table } from '@/server/api/compensation';

import { payPayrollSchema } from '@northledger/validation';
import { buildPayrollPay, payrollTotals } from '@northledger/domain/compensation';
import { Money } from '@northledger/domain/money';
export const POST = withTenant({ capability: 'payroll.write' }, async (request, ctx, params) => {
  const id = idParam(params, 'runId');
  const b = await parseJson(request, payPayrollSchema);
  const itemRows = await rows(
    table(ctx, 'payroll_run_items')
      .select(ITEM_COLUMNS)
      .eq('corporation_id', ctx.corporationId)
      .eq('payroll_run_id', id),
  );
  if (itemRows.length === 0) throw problems.notFound();
  const net = payrollTotals(itemRows.map(itemFromRow)).net;
  const byShareholder = new Map<string, Money>();
  if (b.method === 'shareholder_loan') {
    const emps = await rows(
      table(ctx, 'employees').select('id, shareholder_id').eq('corporation_id', ctx.corporationId),
    );
    const sh = new Map(emps.map((e) => [String(e.id), e.shareholder_id as string | null]));
    for (const r of itemRows) {
      const s = sh.get(String(r.employee_id));
      if (!s)
        throw problems.invalid(
          'Net pay can be credited to a shareholder loan only when every employee on the run is a shareholder.',
        );
      byShareholder.set(
        s,
        (byShareholder.get(s) ?? Money.zero()).add(Money.parse(String(r.net_pay))),
      );
    }
  }
  const entry = await workflow<string>('pay_payroll_run', {
    p_actor_user_id: ctx.userId,
    p_corporation_id: ctx.corporationId,
    p_run_id: id,
    p_paid_on: b.paidOn,
    p_method: b.method,
    p_bank_account_id: b.bankAccountId ?? null,
    p_lines: postingLines(() =>
      buildPayrollPay({
        method: b.method,
        bankAccountId: b.bankAccountId ?? undefined,
        net,
        byShareholder: [...byShareholder.entries()]
          .filter(([, a]) => a.isPositive())
          .map(([shareholderId, a]) => ({ shareholderId, amount: a.toString() })),
      }),
    ),
  });
  return json({ entryId: entry });
});
