import { withUser } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { requireStaff } from '@/server/api/staff';
import { idParam } from '@/server/api/validate';
import { workflow } from '@/server/services/workflows';

/** A metadata summary of one workspace. Refused (and not audited as a read) unless a live, owner-approved grant exists. */
export const GET = withUser({ rateKey: 'admin' }, async (_request, ctx, params) => {
  await requireStaff(ctx);
  const workspaceId = idParam(params, 'workspaceId');
  const summary = await workflow('support_workspace_summary', {
    p_staff_user_id: ctx.userId,
    p_workspace_id: workspaceId,
  });
  return json(summary);
});
