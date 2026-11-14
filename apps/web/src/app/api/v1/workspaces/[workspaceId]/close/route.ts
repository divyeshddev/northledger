import { dbCall } from '@/server/api/db';
import { withWorkspace } from '@/server/api/guards';
import { json } from '@/server/api/respond';

/** Closing makes the workspace read-only. It never deletes statutory records. Needs a recent MFA session (aal2). */
export const POST = withWorkspace({ capability: 'workspace.close' }, async (_request, ctx) => {
  await dbCall(ctx.supabase.rpc('close_workspace', { p_workspace_id: ctx.workspaceId }));
  return json({ ok: true });
});
