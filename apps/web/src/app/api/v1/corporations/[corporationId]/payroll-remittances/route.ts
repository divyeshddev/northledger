import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { parseJson } from '@/server/api/validate';

import { toApi } from '@/server/api/rows';
import { postingLines } from '@/server/api/financial';
import { workflow } from '@/server/services/workflows';
import { rows, table } from '@/server/api/compensation';

import { payrollRemittanceSchema } from '@northledger/validation';
import {
  buildPayrollRemittance,
  remittanceWindow,
  type DueRule,
} from '@northledger/domain/compensation';
import { Money } from '@northledger/domain/money';
import type { IsoDate } from '@northledger/domain/dates';
export const GET = withTenant({ capability: 'payroll.read' }, async (_r, ctx) => {
  const runs = await rows(
    table(ctx, 'payroll_runs')
      .select('id, payment_date, status')
      .eq('corporation_id', ctx.corporationId)
      .in('status', ['approved', 'paid']),
  );
  const totals = await rows(
    table(ctx, 'payroll_run_totals')
      .select('payroll_run_id, remittable_deductions, remittable_employer')
      .eq('corporation_id', ctx.corporationId),
  );
  const tById = new Map(totals.map((t) => [String(t.payroll_run_id), t]));
  const settings = await rows(
    table(ctx, 'corporation_payroll_settings')
      .select('payroll_account_status, remitter_type, effective_from, effective_to')
      .eq('corporation_id', ctx.corporationId),
  );
  const ruleRows = await rows(table(ctx, 'remittance_due_rule_lookup').select('*'));
  const rules: DueRule[] = ruleRows.map((r) => ({
    remitterType: String(r.remitter_type),
    windowKind: r.window_kind as DueRule['windowKind'],
    fromDay: Number(r.from_day),
    toDay: Number(r.to_day),
    monthOffset: Number(r.month_offset),
    dueDay: Number(r.due_day),
    verificationStatus: r.verification_status as DueRule['verificationStatus'],
  }));
  const remitted = await rows(
    table(ctx, 'payroll_remittances')
      .select(
        'id, window_start, window_end, payment_date, bank_account_id, deductions_amount::text, employer_amount::text, reference, created_at',
      )
      .eq('corporation_id', ctx.corporationId)
      .order('payment_date', { ascending: false }),
  );
  const windows = new Map<
    string,
    {
      windowStart: string;
      windowEnd: string;
      dueDate: string | null;
      note: string | null;
      verificationStatus: string | null;
      owedDeductions: Money;
      owedEmployer: Money;
      remitterType: string | null;
    }
  >();
  for (const run of runs) {
    const date = String(run.payment_date) as IsoDate;
    const s = settings.find(
      (x) =>
        String(x.effective_from) <= date &&
        (x.effective_to === null || String(x.effective_to) >= date),
    );
    const type = (s?.remitter_type as string | null) ?? null;
    const w = remittanceWindow(date, type ?? 'regular', rules);
    const key = `${w.windowStart}|${w.windowEnd}`;
    const t = tById.get(String(run.id));
    const cur = windows.get(key) ?? {
      windowStart: w.windowStart,
      windowEnd: w.windowEnd,
      // no remitter type, no due date: the regular schedule is NOT assumed
      dueDate: type ? w.dueDate : null,
      note: type
        ? w.note
        : 'No remitter type is set in the payroll settings, so no due date is worked out. Set it in Corporation settings.',
      verificationStatus: w.verificationStatus,
      owedDeductions: Money.zero(),
      owedEmployer: Money.zero(),
      remitterType: type,
    };
    cur.owedDeductions = cur.owedDeductions.add(
      Money.parse(String(t?.remittable_deductions ?? '0.00')),
    );
    cur.owedEmployer = cur.owedEmployer.add(Money.parse(String(t?.remittable_employer ?? '0.00')));
    windows.set(key, cur);
  }
  const out = [...windows.values()]
    .sort((a, b) => (a.windowStart < b.windowStart ? 1 : -1))
    .map((w) => {
      const done = remitted.filter(
        (r) => r.window_start === w.windowStart && r.window_end === w.windowEnd,
      );
      const rd = done.reduce(
        (a, r) => a.add(Money.parse(String(r.deductions_amount))),
        Money.zero(),
      );
      const re = done.reduce((a, r) => a.add(Money.parse(String(r.employer_amount))), Money.zero());
      return {
        windowStart: w.windowStart,
        windowEnd: w.windowEnd,
        dueDate: w.dueDate,
        confirmDueDate: true,
        note: w.note,
        ruleVerification: w.verificationStatus,
        remitterType: w.remitterType,
        owedDeductions: w.owedDeductions.toString(),
        owedEmployer: w.owedEmployer.toString(),
        remittedDeductions: rd.toString(),
        remittedEmployer: re.toString(),
        outstandingDeductions: w.owedDeductions.sub(rd).toString(),
        outstandingEmployer: w.owedEmployer.sub(re).toString(),
      };
    });
  return json({
    windows: out,
    remittances: remitted.map((r) => toApi(r)),
    estimateNotice:
      'Due dates come from versioned rules that no CPA has validated. Weekends and holidays are not applied: confirm every date with the CRA.',
  });
});
export const POST = withTenant({ capability: 'payroll.write' }, async (request, ctx) => {
  const b = await parseJson(request, payrollRemittanceSchema);
  const id = await workflow<string>('record_payroll_remittance', {
    p_actor_user_id: ctx.userId,
    p_corporation_id: ctx.corporationId,
    p_payload: {
      window_start: b.windowStart,
      window_end: b.windowEnd,
      payment_date: b.paymentDate,
      bank_account_id: b.bankAccountId,
      deductions_amount: b.deductionsAmount,
      employer_amount: b.employerAmount,
      reference: b.reference ?? null,
      client_request_id: b.clientRequestId,
    },
    p_lines: postingLines(() =>
      buildPayrollRemittance({
        bankAccountId: b.bankAccountId,
        deductions: b.deductionsAmount,
        employer: b.employerAmount,
      }),
    ),
  });
  return json({ id }, { status: 201 });
});
