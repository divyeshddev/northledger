import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { dbCall } from '@/server/api/db';
import { parseJson } from '@/server/api/validate';
import { problems } from '@/server/api/problem';
import { postingLines } from '@/server/api/financial';
import { workflow } from '@/server/services/workflows';
import { buildMileageAllowance, mileageAllowance } from '@northledger/domain/accounting';
import { Money } from '@northledger/domain/money';
import { reimburseMileageSchema } from '@northledger/validation';

const TERRITORIES = new Set(['NT', 'NU', 'YT']);
/** Per-kilometre allowance for a personal vehicle: tiered by the recipient's calendar-year kilometres, from the effective-dated rate. An estimate. */
export const POST = withTenant({ capability: 'mileage.write' }, async (request, ctx) => {
  const b = await parseJson(request, reimburseMileageSchema);
  const veh = await dbCall(
    ctx.supabase
      .from('vehicles')
      .select('id, ownership, owner_shareholder_id')
      .eq('corporation_id', ctx.corporationId)
      .eq('id', b.vehicleId)
      .maybeSingle(),
  );
  if (!veh) throw problems.notFound();
  if (veh.ownership !== 'personal' || !veh.owner_shareholder_id)
    throw problems.invalid('A per-kilometre allowance is only for a personally owned vehicle.');
  const corp = await dbCall(
    ctx.supabase.from('corporations').select('province').eq('id', ctx.corporationId).maybeSingle(),
  );
  const region = TERRITORIES.has(corp?.province ?? '') ? 'territories' : 'provinces';
  const rates = (await dbCall(
    ctx.supabase
      .from('vehicle_rates' as never)
      .select('*')
      .eq('region', region)
      .lte('effective_from', b.periodEnd) as never,
  )) as unknown as {
    id: string;
    first_km_limit: number;
    rate_first: string;
    rate_after: string;
    effective_to: string | null;
  }[];
  const rate = (rates ?? []).find((r) => !r.effective_to || r.effective_to >= b.periodEnd);
  if (!rate) throw problems.invalid('No per-kilometre rate is on file for that date.');
  const logs = await dbCall(
    ctx.supabase
      .from('mileage_logs')
      .select('business_km::text')
      .eq('corporation_id', ctx.corporationId)
      .eq('vehicle_id', b.vehicleId)
      .is('reimbursement_id', null)
      .gt('business_km', 0)
      .gte('log_date', b.periodStart)
      .lte('log_date', b.periodEnd),
  );
  const km = Money.sum((logs ?? []).map((l) => Money.parse(String(l.business_km))));
  if (!km.isPositive())
    throw problems.invalid('There are no unreimbursed business trips in that period.');
  const year = b.periodEnd.slice(0, 4);
  const prior = await dbCall(
    ctx.supabase
      .from('mileage_reimbursements')
      .select('km::text')
      .eq('corporation_id', ctx.corporationId)
      .eq('shareholder_id', veh.owner_shareholder_id)
      .gte('period_end', `${year}-01-01`)
      .lte('period_end', `${year}-12-31`),
  );
  const kmBefore = Money.sum((prior ?? []).map((l) => Money.parse(String(l.km))));
  const calc = mileageAllowance({
    km: km.toString(),
    kmBefore: kmBefore.toString(),
    firstKmLimit: rate.first_km_limit,
    rateFirst: String(rate.rate_first),
    rateAfter: String(rate.rate_after),
  });
  const id = await workflow<string>('reimburse_mileage', {
    p_actor_user_id: ctx.userId,
    p_corporation_id: ctx.corporationId,
    p_vehicle_id: b.vehicleId,
    p_period_start: b.periodStart,
    p_period_end: b.periodEnd,
    p_km: km.toString(),
    p_km_before: kmBefore.toString(),
    p_rate_rule_id: rate.id,
    p_amount: calc.amount,
    p_client_request_id: b.clientRequestId,
    p_lines: postingLines(() =>
      buildMileageAllowance({ amount: calc.amount, shareholderId: veh.owner_shareholder_id! }),
    ),
  });
  // spec 12.5: a per-km allowance and actual vehicle expenses for the same vehicle and period need a visible warning
  const actual = await dbCall(
    ctx.supabase
      .from('expenses')
      .select('id')
      .eq('corporation_id', ctx.corporationId)
      .eq('vehicle_id', b.vehicleId)
      .eq('status', 'posted')
      .gte('expense_date', b.periodStart)
      .lte('expense_date', b.periodEnd)
      .limit(1),
  );
  return json(
    {
      id,
      amount: calc.amount,
      km: km.toString(),
      kmAtFirstRate: calc.kmAtFirstRate,
      kmAtSecondRate: calc.kmAtSecondRate,
      warning:
        (actual ?? []).length > 0
          ? "Actual operating expenses were also entered for this vehicle in this period. Claiming both a per-kilometre allowance and actual expenses needs your accountant's review."
          : null,
      notice:
        'The allowance is an estimate from the recorded per-kilometre rate. Whether it applies to this person is a question for your accountant.',
    },
    { status: 201 },
  );
});
