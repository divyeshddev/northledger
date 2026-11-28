import { PLANS, isPlanKey, type PlanKey } from '@northledger/domain/billing';
import { dbCall } from '@/server/api/db';
import { withWorkspace } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { PURCHASABLE_PLANS, INTERVALS, priceIdFor, stripeSecretKey } from '@/server/billing/config';

/** The owner's billing view: mode and plan from the database, the synced subscription, and what can be bought. */
export const GET = withWorkspace({ capability: 'billing.manage' }, async (_request, ctx) => {
  const ent = await dbCall(
    ctx.supabase
      .from('workspace_entitlements')
      .select('mode, plan_key')
      .eq('workspace_id', ctx.workspaceId)
      .maybeSingle(),
  );
  const subs = await dbCall(
    ctx.supabase
      .from('subscriptions')
      .select(
        'stripe_status, plan_key, billing_interval, current_period_end, trial_end, cancel_at_period_end, past_due_since, synced_at',
      )
      .eq('workspace_id', ctx.workspaceId)
      .order('synced_at', { ascending: false, nullsFirst: false })
      .limit(5),
  );
  const pk = ent?.plan_key ?? '';
  const planKey: PlanKey = isPlanKey(pk) ? pk : 'free';
  return json({
    mode: ent?.mode ?? 'free',
    planKey,
    limits: PLANS[planKey].limits,
    subscriptions: subs.map((s) => ({
      status: s.stripe_status,
      planKey: s.plan_key,
      interval: s.billing_interval,
      currentPeriodEnd: s.current_period_end,
      trialEnd: s.trial_end,
      cancelAtPeriodEnd: s.cancel_at_period_end,
      pastDueSince: s.past_due_since,
    })),
    configured: stripeSecretKey() !== null,
    offers: PURCHASABLE_PLANS.flatMap((plan) =>
      INTERVALS.filter((interval) => priceIdFor(plan, interval) !== null).map((interval) => ({
        plan,
        interval,
        limits: PLANS[plan].limits,
      })),
    ),
  });
});
