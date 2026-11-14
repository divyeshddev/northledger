import { dbCall } from '@/server/api/db';
import { withWorkspace } from '@/server/api/guards';
import { json } from '@/server/api/respond';

export const GET = withWorkspace({ capability: 'member.read' }, async (_request, ctx) => {
  const members = await dbCall(
    ctx.supabase
      .from('workspace_members')
      .select('user_id, role, corporation_scope, joined_at')
      .eq('workspace_id', ctx.workspaceId)
      .eq('status', 'active')
      .order('joined_at'),
  );
  const ids = members.map((m) => m.user_id);
  const profiles = ids.length
    ? await dbCall(ctx.supabase.from('profiles').select('id, full_name, email').in('id', ids))
    : [];
  const byId = new Map(profiles.map((p) => [p.id, p]));
  const access = await dbCall(
    ctx.supabase
      .from('corporation_members')
      .select('user_id, corporation_id')
      .eq('workspace_id', ctx.workspaceId),
  );
  return json({
    items: members.map((m) => ({
      userId: m.user_id,
      role: m.role,
      corporationScope: m.corporation_scope,
      joinedAt: m.joined_at,
      fullName: byId.get(m.user_id)?.full_name ?? '',
      email: byId.get(m.user_id)?.email ?? null,
      corporationIds: access.filter((a) => a.user_id === m.user_id).map((a) => a.corporation_id),
    })),
  });
});
