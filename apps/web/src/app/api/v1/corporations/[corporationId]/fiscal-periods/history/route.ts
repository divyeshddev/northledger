import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';

import { toApi } from '@/server/api/rows';

import { rows, table } from '@/server/api/compensation';

export const GET = withTenant({ capability: 'report.read' }, async (_r, ctx) => {
  const items = await rows(
    table(ctx, 'period_lock_history')
      .select('*')
      .eq('corporation_id', ctx.corporationId)
      .order('occurred_at', { ascending: false })
      .limit(200),
  );
  return json({ items: items.map((r) => toApi(r)) });
});
