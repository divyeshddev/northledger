import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { idParam, parseJson } from '@/server/api/validate';
import { problems } from '@/server/api/problem';
import { toApi, toColumns } from '@/server/api/rows';

import { workflow } from '@/server/services/workflows';
import { ITEM_COLUMNS, itemFromRow, rows, table } from '@/server/api/compensation';

import { payrollRunSchema } from '@northledger/validation';
import { Money } from '@northledger/domain/money';
import { payrollItemWarnings, payrollTotals } from '@northledger/domain/compensation';
export const GET = withTenant({ capability: 'payroll.read' }, async (_r, ctx, params) => {
  const id = idParam(params, 'runId');
  const run = (
    await rows(
      table(ctx, 'payroll_runs')
        .select(
          'id, pay_period_start, pay_period_end, payment_date, tax_year, status, notes, paid_on, settlement_method, paid_bank_account_id, reversed_on, reverse_reason, reviewed_at, approved_at, row_version, created_at',
        )
        .eq('corporation_id', ctx.corporationId)
        .eq('id', id),
    )
  )[0];
  if (!run) throw problems.notFound();
  const itemRows = await rows(
    table(ctx, 'payroll_run_items')
      .select(ITEM_COLUMNS)
      .eq('corporation_id', ctx.corporationId)
      .eq('payroll_run_id', id),
  );
  const emps = await rows(
    table(ctx, 'employees')
      .select('id, full_name, shareholder_id, province_of_employment')
      .eq('corporation_id', ctx.corporationId),
  );
  const empById = new Map(emps.map((e) => [String(e.id), e]));
  const profiles = await rows(
    table(ctx, 'payroll_profiles')
      .select('employee_id, ei_eligibility_status')
      .eq('corporation_id', ctx.corporationId)
      .is('effective_to', null),
  );
  const eiBy = new Map(
    profiles.map((p) => [String(p.employee_id), String(p.ei_eligibility_status)]),
  );
  const otherRuns = await rows(
    table(ctx, 'payroll_runs')
      .select('id')
      .eq('corporation_id', ctx.corporationId)
      .eq('tax_year', run.tax_year as number)
      .in('status', ['approved', 'paid'])
      .neq('id', id),
  );
  const prior =
    otherRuns.length === 0
      ? []
      : await rows(
          table(ctx, 'payroll_run_items')
            .select('employee_id, gross_wages::text, cpp::text, ei::text')
            .eq('corporation_id', ctx.corporationId)
            .in(
              'payroll_run_id',
              otherRuns.map((r) => String(r.id)),
            ),
        );
  const refRows = await rows(
    table(ctx, 'payroll_reference_lookup')
      .select('kind, value, verification_status')
      .eq('tax_year', run.tax_year as number),
  );
  const refOf = (k: string) => refRows.find((r) => r.kind === k);
  const reference =
    refRows.length === 0
      ? null
      : {
          taxYear: run.tax_year as number,
          cppMaxEmployee: (refOf('cpp_max_employee')?.value as string) ?? null,
          eiMaxInsurable: (refOf('ei_max_insurable')?.value as string) ?? null,
          eiEmployeeRatePercent: (refOf('ei_employee_rate_percent')?.value as string) ?? null,
          eiEmployerMultiple: (refOf('ei_employer_multiple')?.value as string) ?? null,
          verificationStatus:
            (refOf('cpp_max_employee')?.verification_status as
              'verified' | 'model_extracted' | 'unverified') ?? 'unverified',
        };
  const inputs = itemRows.map(itemFromRow);
  const items = itemRows.map((r, idx) => {
    const emp = empById.get(String(r.employee_id));
    const ytd = prior.filter((p) => p.employee_id === r.employee_id);
    const sum = (k: string) =>
      Money.sum(ytd.map((p) => Money.parse(String(p[k] ?? '0.00')))).toString();
    const warnings = payrollItemWarnings({
      item: inputs[idx]!,
      ytdBefore: { cpp: sum('cpp'), ei: sum('ei'), gross: sum('gross_wages') },
      reference,
      eiStatus:
        (eiBy.get(String(r.employee_id)) as 'unreviewed' | 'insurable' | 'not_insurable') ??
        'no_profile',
      isShareholder: !!emp?.shareholder_id,
      province: String(emp?.province_of_employment ?? ''),
    });
    return {
      ...toApi(r),
      employeeName: emp?.full_name ?? null,
      shareholderId: emp?.shareholder_id ?? null,
      eiStatus: eiBy.get(String(r.employee_id)) ?? 'no_profile',
      warnings,
    };
  });
  return json({ ...toApi(run), items, totals: payrollTotals(inputs), reference });
});
export const PUT = withTenant({ capability: 'payroll.write' }, async (request, ctx, params) => {
  const id = idParam(params, 'runId');
  const body = await parseJson(request, payrollRunSchema);
  const { items, ...head } = body;
  await workflow('save_payroll_run', {
    p_actor_user_id: ctx.userId,
    p_corporation_id: ctx.corporationId,
    p_run_id: id,
    p_payload: { ...toColumns(head), items: items.map((i) => toColumns(i)) },
  });
  return json({ id });
});
export const DELETE = withTenant({ capability: 'payroll.write' }, async (_r, ctx, params) => {
  await workflow('delete_payroll_run_draft', {
    p_actor_user_id: ctx.userId,
    p_corporation_id: ctx.corporationId,
    p_run_id: idParam(params, 'runId'),
  });
  return json({ ok: true });
});
