import { requestSupportAccessSchema } from '@northledger/validation';
import { withUser } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { requireStaff } from '@/server/api/staff';
import { parseJson } from '@/server/api/validate';
import { workflow } from '@/server/services/workflows';

/** Platform staff ask for access to one workspace. Nothing is readable until the workspace Owner approves. */
export const POST = withUser({ rateKey: 'admin-request' }, async (request, ctx) => {
  await requireStaff(ctx);
  const body = await parseJson(request, requestSupportAccessSchema);
  const id = await workflow<string>('staff_request_support_access', {
    p_staff_user_id: ctx.userId,
    p_workspace_id: body.workspaceId,
    p_scope: 'read_metadata',
    p_reason: body.reason,
  });
  return json({ id }, { status: 201 });
});
