import { onboardingProgress, type OnboardingFacts } from '@northledger/domain/business';
import { setOnboardingStepSchema } from '@northledger/validation';
import { dbCall, dbPage } from '@/server/api/db';
import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { parseJson } from '@/server/api/validate';

const count = async (q: Parameters<typeof dbPage>[0]) => (await dbPage(q)).count;

/** Progress through the guided setup. Done = the user said so OR the records it collects already exist. */
export const GET = withTenant(
  { capability: 'corporation.operational_settings' },
  async (_request, ctx) => {
    const corp = await dbCall(
      ctx.supabase
        .from('corporations')
        .select('onboarding_steps, address_line1, industry, website')
        .eq('id', ctx.corporationId)
        .maybeSingle(),
    );
    const c = ctx.supabase;
    const id = ctx.corporationId;
    const head = { count: 'exact', head: true } as const;
    const [shareholders, gst, banks, clients, contracts, balances] = await Promise.all([
      count(c.from('shareholders').select('id', head).eq('corporation_id', id)),
      count(c.from('corporation_gst_registrations').select('id', head).eq('corporation_id', id)),
      count(c.from('bank_accounts').select('id', head).eq('corporation_id', id)),
      count(c.from('clients').select('id', head).eq('corporation_id', id)),
      count(c.from('contracts').select('id', head).eq('corporation_id', id)),
      count(c.from('opening_balance_sets').select('id', head).eq('corporation_id', id)),
    ]);
    const facts: OnboardingFacts = {
      hasProfileDetails: Boolean(corp?.address_line1 || corp?.industry || corp?.website),
      hasShareholders: shareholders > 0,
      hasGstRecord: gst > 0,
      hasBankAccounts: banks > 0,
      hasClient: clients > 0,
      hasContract: contracts > 0,
      hasOpeningBalances: balances > 0,
    };
    return json(onboardingProgress(corp?.onboarding_steps as Record<string, string> | null, facts));
  },
);

export const PUT = withTenant(
  { capability: 'corporation.operational_settings' },
  async (request, ctx) => {
    const b = await parseJson(request, setOnboardingStepSchema);
    await dbCall(
      ctx.supabase.rpc('set_onboarding_step', {
        p_corporation_id: ctx.corporationId,
        p_step: b.step,
        p_state: b.state,
      }),
    );
    return json({ ok: true });
  },
);
