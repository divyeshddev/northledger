import { ownershipAdvisories, type Holding } from '@northledger/domain/business';
import { createShareholderWithHoldingSchema } from '@northledger/validation';
import { dbCall } from '@/server/api/db';
import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { HOLDING_COLUMNS, HOLDING_DECIMALS, SHAREHOLDER_COLUMNS } from '@/server/api/resources';
import { toApi } from '@/server/api/rows';
import { parseJson } from '@/server/api/validate';

/** Shareholders with their dated holdings, and the informational ownership advisories computed by the domain package. */
export const GET = withTenant({ capability: 'shareholder.read' }, async (_request, ctx) => {
  const [people, holdings, corp] = await Promise.all([
    dbCall(
      ctx.supabase
        .from('shareholders')
        .select(SHAREHOLDER_COLUMNS)
        .eq('corporation_id', ctx.corporationId)
        .order('name'),
    ),
    dbCall(
      ctx.supabase
        .from('shareholdings')
        .select(HOLDING_COLUMNS)
        .eq('corporation_id', ctx.corporationId)
        .order('effective_from', { ascending: false }),
    ),
    dbCall(
      ctx.supabase
        .from('corporations')
        .select('timezone')
        .eq('id', ctx.corporationId)
        .maybeSingle(),
    ),
  ]);
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: corp?.timezone ?? 'America/Toronto',
  }).format(new Date());
  const domainHoldings: Holding[] = holdings.map((h) => ({
    shareholderId: h.shareholder_id,
    shareClass: h.share_class,
    isVoting: h.class_is_voting,
    percentage: String(h.ownership_percentage),
    effectiveFrom: h.effective_from,
    effectiveTo: h.effective_to,
  }));
  return json({
    items: people.map((p) => ({
      ...toApi(p),
      holdings: holdings
        .filter((h) => h.shareholder_id === p.id)
        .map((h) => toApi(h, HOLDING_DECIMALS)),
    })),
    advisories: ownershipAdvisories(domainHoldings, today as never).map((a) => a.message),
    asOf: today,
  });
});

export const POST = withTenant({ capability: 'shareholder.write' }, async (request, ctx) => {
  const { name, holding } = await parseJson(request, createShareholderWithHoldingSchema);
  const row = await dbCall(
    ctx.supabase
      .from('shareholders')
      .insert({ corporation_id: ctx.corporationId, name } as never)
      .select(SHAREHOLDER_COLUMNS)
      .single(),
    { conflict: 'A shareholder with that name already exists.' },
  );
  if (holding) {
    await dbCall(
      ctx.supabase.rpc('set_shareholding', {
        p_corporation_id: ctx.corporationId,
        p_shareholder_id: row.id,
        p_share_class: holding.shareClass,
        p_class_is_voting: holding.isVoting,
        p_ownership_percentage: holding.ownershipPercentage as unknown as number,
        p_effective_from: holding.effectiveFrom,
      }),
    );
  }
  return json(toApi(row), { status: 201 });
});
