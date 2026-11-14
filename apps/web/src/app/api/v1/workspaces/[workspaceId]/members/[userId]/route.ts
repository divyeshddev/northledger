import { changeMemberSchema, uuid } from '@northledger/validation';
import { dbCall } from '@/server/api/db';
import { withWorkspace } from '@/server/api/guards';
import { problems } from '@/server/api/problem';
import { json } from '@/server/api/respond';
import { parseJson } from '@/server/api/validate';

// The guard proves the caller belongs to this workspace; who they may change, and to what, is the database's role ceiling.
export const PATCH = withWorkspace({}, async (request, ctx, params) => {
  const target = uuid.safeParse(params.userId);
  if (!target.success) throw problems.notFound();
  const body = await parseJson(request, changeMemberSchema);
  if (body.role) {
    await dbCall(
      ctx.supabase.rpc('change_member_role', {
        p_workspace_id: ctx.workspaceId,
        p_user_id: target.data,
        p_role: body.role,
      }),
    );
  }
  if (body.corporationScope) {
    await dbCall(
      ctx.supabase.rpc('set_member_scope', {
        p_workspace_id: ctx.workspaceId,
        p_user_id: target.data,
        p_corporation_scope: body.corporationScope,
        p_corporation_ids: body.corporationIds,
      }),
    );
  }
  return json({ ok: true });
});

export const DELETE = withWorkspace({}, async (_request, ctx, params) => {
  const target = uuid.safeParse(params.userId);
  if (!target.success) throw problems.notFound();
  await dbCall(
    ctx.supabase.rpc('remove_member', { p_workspace_id: ctx.workspaceId, p_user_id: target.data }),
  );
  return json({ ok: true });
});
