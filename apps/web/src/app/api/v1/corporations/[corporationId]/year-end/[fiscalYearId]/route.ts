import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { idParam } from '@/server/api/validate';

import { workflow } from '@/server/services/workflows';

export const GET = withTenant({ capability: 'report.read' }, async (_r, ctx, params) => {
  const checklist = await workflow<Record<string, unknown>>('year_end_checklist', {
    p_actor_user_id: ctx.userId,
    p_corporation_id: ctx.corporationId,
    p_fiscal_year_id: idParam(params, 'fiscalYearId'),
  });
  return json({
    ...checklist,
    notice:
      'This checklist counts what needs attention. It changes nothing: closing the year is a separate step, normally taken after your accountant confirms.',
  });
});
