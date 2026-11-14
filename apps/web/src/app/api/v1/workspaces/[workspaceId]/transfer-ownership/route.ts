import { transferOwnershipSchema } from '@northledger/validation';
import { dbCall } from '@/server/api/db';
import { withWorkspace } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { parseJson } from '@/server/api/validate';

export const POST = withWorkspace({ capability: 'ownership.transfer' }, async (request, ctx) => {
  const body = await parseJson(request, transferOwnershipSchema);
  await dbCall(
    ctx.supabase.rpc('transfer_ownership', {
      p_workspace_id: ctx.workspaceId,
      p_to_user_id: body.toUserId,
    }),
  );
  return json({ ok: true });
});
