import { dbCall } from '@/server/api/db';
import { withWorkspace } from '@/server/api/guards';
import { json } from '@/server/api/respond';

export const POST = withWorkspace({}, async (_request, ctx) => {
  await dbCall(ctx.supabase.rpc('leave_workspace', { p_workspace_id: ctx.workspaceId }));
  return json({ ok: true });
});
