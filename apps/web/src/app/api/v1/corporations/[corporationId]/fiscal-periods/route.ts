import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';

import { toApi } from '@/server/api/rows';

import { rows, table } from '@/server/api/compensation';

export const GET = withTenant({ capability: 'report.read_limited' }, async (_r, ctx) => {
  const items = await rows(
    table(ctx, 'fiscal_period_list')
      .select('*')
      .eq('corporation_id', ctx.corporationId)
      .order('period_start', { ascending: false })
      .limit(400),
  );
  return json({ items: items.map((r) => toApi(r)) });
});
