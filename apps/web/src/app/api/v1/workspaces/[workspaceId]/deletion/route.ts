import { requestDeletionSchema } from '@northledger/validation';
import { dbCall } from '@/server/api/db';
import { withWorkspace } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { parseJson } from '@/server/api/validate';
import { setRenewal } from '@/server/services/workspace-deletion';

/**
 * Workspace deletion (Owner, recent MFA). It is a request with a 30-day grace period, never an instant delete: the workspace turns
 * read-only at once, statutory records are kept for six years after the latest fiscal year, and the owner can cancel until the
 * grace period ends. The database enforces every rule; this route re-checks nothing, it only forwards the verified user.
 */
export const GET = withWorkspace({ capability: 'workspace.close' }, async (_request, ctx) => {
  const status = await dbCall(
    ctx.supabase.rpc('workspace_deletion_status', { p_workspace_id: ctx.workspaceId }),
  );
  return json(status);
});

export const POST = withWorkspace({ capability: 'workspace.close' }, async (request, ctx) => {
  const body = await parseJson(request, requestDeletionSchema);
  const result = await dbCall(
    ctx.supabase.rpc('request_workspace_deletion', {
      p_workspace_id: ctx.workspaceId,
      p_confirm_name: body.confirmName,
      p_export_acknowledged: body.exportAcknowledged,
    }),
  );
  // Stop renewal at the end of the paid period (reversible). A Stripe problem is reported, not hidden, and does not undo the request.
  const billing = await setRenewal(ctx.workspaceId, false);
  return json({ ...(result as Record<string, unknown>), billing });
});

export const DELETE = withWorkspace({ capability: 'workspace.close' }, async (_request, ctx) => {
  await dbCall(ctx.supabase.rpc('cancel_workspace_deletion', { p_workspace_id: ctx.workspaceId }));
  const billing = await setRenewal(ctx.workspaceId, true);
  return json({ ok: true, billing });
});
