import { dbCall } from '@/server/api/db';
import { withWorkspace } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { toApi } from '@/server/api/rows';

/** What support has asked for and done in this workspace. Owners and Admins can read it, always (even when read-only). */
export const GET = withWorkspace({ capability: 'audit.read_workspace' }, async (_request, ctx) => {
  const grants = await dbCall(
    ctx.supabase.rpc('workspace_support_access', { p_workspace_id: ctx.workspaceId }),
  );
  const activity = await dbCall(
    ctx.supabase
      .from('audit_log_view')
      .select('id, action, entity_id, created_at, metadata')
      .eq('workspace_id', ctx.workspaceId)
      .is('corporation_id', null)
      .like('action', 'support_access.%')
      .order('created_at', { ascending: false })
      .limit(100),
  );
  return json({
    grants: (grants ?? []).map((g) => toApi(g)),
    activity: (activity ?? []).map((a) => toApi(a)),
    role: ctx.role,
  });
});
