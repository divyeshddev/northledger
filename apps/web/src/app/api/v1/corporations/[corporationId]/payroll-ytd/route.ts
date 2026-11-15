import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { parseQuery } from '@/server/api/validate';

import { toApi } from '@/server/api/rows';

import { rows, table } from '@/server/api/compensation';
import { z } from 'zod';
export const GET = withTenant({ capability: 'payroll.read' }, async (request, ctx) => {
  const q = parseQuery(request, z.object({ taxYear: z.coerce.number().int().optional() }));
  let query = table(ctx, 'payroll_ytd').select('*').eq('corporation_id', ctx.corporationId);
  if (q.taxYear) query = query.eq('tax_year', q.taxYear);
  return json({
    items: (await rows(query.order('tax_year', { ascending: false }).order('full_name'))).map((r) =>
      toApi(r),
    ),
  });
});
