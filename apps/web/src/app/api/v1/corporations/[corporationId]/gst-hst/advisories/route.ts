import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';

import { workflow } from '@/server/services/workflows';
import { rows, table } from '@/server/api/compensation';

import { Money } from '@northledger/domain/money';
import { quickMethodLimitAdvisory, smallSupplierAdvisory } from '@northledger/domain/tax';
import { ruleRef, ruleSet } from '@/server/api/compensation';
export const GET = withTenant({ capability: 'gst.read' }, async (_r, ctx) => {
  const today = new Date().toISOString().slice(0, 10);
  const quarters = await workflow<{ quarter_start: string; revenue: string; tax: string }[]>(
    'gst_hst_threshold_data',
    {
      p_actor_user_id: ctx.userId,
      p_corporation_id: ctx.corporationId,
      p_asof: today,
    },
  );
  const q = quarters.map((x) => ({
    quarterStart: x.quarter_start,
    revenue: Money.parse(String(x.revenue ?? '0.00')).toString(),
    tax: Money.parse(String(x.tax ?? '0.00')).toString(),
  }));
  const regs = await rows(
    table(ctx, 'corporation_gst_registrations')
      .select('registered, effective_from, effective_to')
      .eq('corporation_id', ctx.corporationId)
      .eq('registered', true),
  );
  const registered = regs.some(
    (r) =>
      String(r.effective_from) <= today &&
      (r.effective_to === null || String(r.effective_to) >= today),
  );
  const ref = await ruleSet(ctx, today);
  const threshold = ref.rules.find((r) => r.rule_type === 'small_supplier_threshold');
  const limit = ref.rules.find((r) => r.rule_type === 'quick_method_eligibility_limit');
  const methods = await rows(
    table(ctx, 'corporation_gst_methods')
      .select('method, effective_from, effective_to')
      .eq('corporation_id', ctx.corporationId),
  );
  const isQuick = methods.some(
    (m) =>
      m.method === 'quick' &&
      String(m.effective_from) <= today &&
      (m.effective_to === null || String(m.effective_to) >= today),
  );
  const meta = { calculatedAt: new Date().toISOString(), taxYear: Number(today.slice(0, 4)) };
  return json({
    smallSupplier: threshold
      ? smallSupplierAdvisory({
          quarters: q,
          threshold: String(threshold.value),
          registered,
          ruleVersions: [ruleRef('small_supplier_threshold', threshold)],
          ...meta,
        })
      : null,
    // the Quick Method limit is only worth saying to a corporation that uses the method
    quickMethodLimit:
      limit && isQuick
        ? quickMethodLimitAdvisory({
            quarters: q,
            limit: String(limit.value),
            ruleVersions: [ruleRef('quick_method_eligibility_limit', limit)],
            ...meta,
          })
        : null,
  });
});
