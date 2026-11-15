import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';

import { toApi } from '@/server/api/rows';

import { rows, table } from '@/server/api/compensation';

export const GET = withTenant({ capability: 'gst.read' }, async (_r, ctx) => {
  const items = await rows(
    table(ctx, 'gst_hst_period_overview')
      .select('*')
      .eq('corporation_id', ctx.corporationId)
      .order('period_start', { ascending: false })
      .limit(200),
  );
  const regs = await rows(
    table(ctx, 'corporation_gst_registrations')
      .select('registered, filing_frequency, effective_from, effective_to')
      .eq('corporation_id', ctx.corporationId)
      .order('effective_from', { ascending: false }),
  );
  return json({
    items: items.map((r) => ({ ...toApi(r), confirmDueDate: true })),
    registrations: regs.map((r) => toApi(r)),
    notice:
      'Due dates are worked out from your filing frequency. Weekends and holidays are not applied: confirm each date with the CRA.',
  });
});
