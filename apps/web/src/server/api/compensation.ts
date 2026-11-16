import type { TenantContext } from './guards';
import { dbCall } from './db';
import { problems } from './problem';
import { toApi } from './rows';
import { Money } from '@northledger/domain/money';
import { workflow } from '../services/workflows';
import {
  buildWorksheet,
  type PayrollItemInput,
  type QuickInputs,
  type QuickRate,
  type RuleVersionRef,
  type Worksheet,
  type WorksheetFigures,
} from '@northledger/domain';

/** Phase 5 read helpers shared by the route handlers. Tables new in Phase 5 are read with a cast until types are regenerated. */
type Row = Record<string, unknown>;
export const rows = async (q: unknown): Promise<Row[]> =>
  ((await dbCall(q as never)) ?? []) as unknown as Row[];
export const table = (ctx: TenantContext, name: string) => ctx.supabase.from(name as never);

export interface RefRow {
  id: string;
  effective_from: string;
  effective_to: string | null;
  source_url: string;
  verified_at: string | null;
  verification_status: RuleVersionRef['verificationStatus'];
}
const inForce = <T extends RefRow>(list: T[], date: string) =>
  list.filter(
    (r) => r.effective_from <= date && (r.effective_to === null || r.effective_to >= date),
  );

export function ruleRef(rule: string, r: RefRow): RuleVersionRef {
  return {
    rule,
    id: r.id,
    verificationStatus: r.verification_status,
    sourceUrl: r.source_url,
    verifiedAt: r.verified_at,
    effectiveFrom: r.effective_from,
  };
}

export function itemFromRow(r: Row): PayrollItemInput {
  const s = (k: string) => String(r[k] ?? '0.00');
  return {
    employeeId: String(r.employee_id),
    grossWages: s('gross_wages'),
    federalTax: s('federal_tax'),
    provincialTax: s('provincial_tax'),
    cpp: s('cpp'),
    cpp2: s('cpp2'),
    ei: s('ei'),
    otherDeductions: s('other_deductions'),
    netPay: s('net_pay'),
    employerCpp: s('employer_cpp'),
    employerEi: s('employer_ei'),
    employerBenefits: s('employer_benefits'),
  };
}
export const ITEM_COLUMNS =
  'id, payroll_run_id, employee_id, gross_wages::text, federal_tax::text, provincial_tax::text, cpp::text, cpp2::text, ei::text, other_deductions::text, net_pay::text, employer_cpp::text, employer_ei::text, employer_benefits::text, notes';

/** The ledger sends money as text; it is normalised with Money (never a JavaScript number) before it reaches a posting line. */
const n = (v: unknown) => Money.parse(String(v ?? '0.00')).toString();
export function figuresFromData(d: Row): WorksheetFigures {
  const list = (v: unknown) =>
    ((v ?? []) as { tax_code: string; amount: string }[]).map((x) => ({
      taxCode: x.tax_code,
      amount: n(x.amount),
    }));
  return {
    taxCollected: n(d.tax_collected),
    itcClaimed: n(d.itc_claimed),
    salesTotal: n(d.sales_total),
    restrictedInputTax: n(d.restricted_input_tax),
    revenueByCode: list(d.revenue_by_code),
    taxByCode: list(d.tax_by_code),
    lateCorrectionLines: Number(d.late_correction_lines ?? 0),
    quickTaxableBefore: n(d.quick_taxable_before),
  };
}

export async function ruleSet(ctx: TenantContext, date: string) {
  const [rules, cols, rates] = await Promise.all([
    rows(ctx.supabase.from('gst_hst_rule_lookup' as never).select('*')),
    rows(ctx.supabase.from('quick_method_column_lookup' as never).select('*')),
    rows(ctx.supabase.from('quick_method_rate_lookup' as never).select('*')),
  ]);
  return {
    rules: inForce(rules as unknown as (RefRow & Row)[], date),
    columns: inForce(cols as unknown as (RefRow & Row)[], date),
    rates: inForce(rates as unknown as (RefRow & Row)[], date),
  };
}

export interface LoadedWorksheet {
  period: Row;
  worksheet: Worksheet;
  figures: WorksheetFigures;
  method: 'regular' | 'quick';
  /** 'snapshot': what was recorded when the return was filed. 'live': worked out now from the ledger. */
  source: 'snapshot' | 'live';
  /** A filed return whose attributed ledger totals no longer equal its snapshot (a defect to investigate, never a silent change). */
  liveDiffers: boolean;
  /** False: Quick Method is recordkeeping-only, no estimate is calculated. */
  quickEstimateEnabled: boolean;
}

/** The worksheet for one period: ledger figures (through the workflow read), the rules in force, and the domain arithmetic. */
export async function loadWorksheet(
  ctx: TenantContext,
  periodId: string,
): Promise<LoadedWorksheet> {
  const period = (await dbCall(
    ctx.supabase
      .from('gst_hst_period_overview' as never)
      .select('*')
      .eq('corporation_id', ctx.corporationId)
      .eq('id', periodId)
      .maybeSingle() as never,
  )) as unknown as Row | null;
  if (!period) throw problems.notFound();
  const data = await workflow<Row>('gst_hst_worksheet_data', {
    p_actor_user_id: ctx.userId,
    p_corporation_id: ctx.corporationId,
    p_period_id: periodId,
  });
  const figures = figuresFromData(data);
  const method = (data.method === 'quick' ? 'quick' : 'regular') as 'regular' | 'quick';
  const start = String(period.period_start);
  const corp = (await dbCall(
    ctx.supabase.from('corporations').select('province').eq('id', ctx.corporationId).maybeSingle(),
  )) as { province: string } | null;
  const province = corp?.province ?? 'ON';
  const ref = await ruleSet(ctx, start);
  const column = ref.columns.find((c) => c.jurisdiction === province);
  const credit = ref.rules.find((r) => r.rule_type === 'quick_method_credit_percent');
  const cap = ref.rules.find((r) => r.rule_type === 'quick_method_credit_cap');
  const ruleVersions: RuleVersionRef[] = [];
  let quick: QuickInputs | undefined;
  // recordkeeping-only until a CPA has validated the Quick Method calculation (D-115): the flag is reference data
  const flags = await rows(
    ctx.supabase.from('feature_flag_lookup' as never).select('key, enabled'),
  );
  const estimateOn = flags.some((f) => f.key === 'quick_method_estimate' && f.enabled === true);
  if (method === 'quick' && estimateOn) {
    const usedRates: QuickRate[] = ref.rates.map((r) => ({
      rateColumn: Number(r.rate_column),
      applicableRate: String(r.applicable_rate),
      remittancePercent: String(r.remittance_percent),
      id: r.id,
      verificationStatus: r.verification_status,
      sourceUrl: r.source_url,
      verifiedAt: r.verified_at,
    }));
    const colNo = column ? Number(column.rate_column) : null;
    quick = {
      rateColumn: colNo,
      rates: usedRates,
      creditPercent: String(credit?.value ?? '1'),
      creditCap: String(cap?.value ?? '30000'),
    };
    if (column) ruleVersions.push(ruleRef('quick_method_column', column));
    for (const r of ref.rates.filter((x) => colNo !== null && Number(x.rate_column) === colNo))
      ruleVersions.push(ruleRef(`quick_method_rate_${r.applicable_rate}`, r));
    if (credit) ruleVersions.push(ruleRef('quick_method_credit_percent', credit));
    if (cap) ruleVersions.push(ruleRef('quick_method_credit_cap', cap));
  }
  const rateRows = await rows(
    ctx.supabase
      .from('tax_rate_lookup' as never)
      .select('value::text, effective_from, effective_to, source_url, verification_status')
      .eq('rule', 'gst_hst')
      .eq('scope', province),
  );
  for (const r of rateRows.filter(
    (x) =>
      String(x.effective_from) <= start &&
      (x.effective_to === null || String(x.effective_to) >= start),
  ))
    ruleVersions.push({
      rule: `gst_hst_rate_${province}`,
      id: null,
      verificationStatus: r.verification_status as RuleVersionRef['verificationStatus'],
      sourceUrl: String(r.source_url),
      verifiedAt: null,
    });
  const liveWorksheet = buildWorksheet({
    method,
    figures,
    quick,
    provinceLabel: `${province} (supplier's province; rate follows the place of supply)`,
    taxYear: Number(start.slice(0, 4)),
    calculatedAt: new Date().toISOString(),
    ruleVersions,
  });
  const stored = period.snapshot as Worksheet | null;
  const filed = period.status === 'filed' && !!stored;
  const liveDiffers =
    filed &&
    (figures.taxCollected !== n(period.tax_collected) ||
      figures.itcClaimed !== n(period.itc_claimed));
  return {
    period,
    worksheet: filed ? stored : liveWorksheet,
    figures,
    method,
    source: filed ? 'snapshot' : 'live',
    liveDiffers,
    quickEstimateEnabled: estimateOn,
  };
}

export const apiRow = (r: Row) => toApi(r);
