import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { idParam } from '@/server/api/validate';

import { toApi } from '@/server/api/rows';

import { loadWorksheet } from '@/server/api/compensation';

export const GET = withTenant({ capability: 'gst.read' }, async (_r, ctx, params) => {
  const { period, worksheet, method, source, liveDiffers, quickEstimateEnabled } =
    await loadWorksheet(ctx, idParam(params, 'periodId'));
  return json({
    period: toApi(period),
    method,
    worksheet,
    source,
    liveDiffers,
    quickEstimateEnabled,
  });
});
