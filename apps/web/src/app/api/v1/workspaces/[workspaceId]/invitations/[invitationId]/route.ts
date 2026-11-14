import { uuid } from '@northledger/validation';
import { dbCall } from '@/server/api/db';
import { withWorkspace } from '@/server/api/guards';
import { problems } from '@/server/api/problem';
import { json } from '@/server/api/respond';

export const DELETE = withWorkspace(
  { capability: ['member.remove', 'member.remove_limited'] },
  async (_request, ctx, params) => {
    const id = uuid.safeParse(params.invitationId);
    if (!id.success) throw problems.notFound();
    // the database confirms the invitation belongs to a workspace the caller manages
    await dbCall(ctx.supabase.rpc('revoke_invitation', { p_invitation_id: id.data }));
    return json({ ok: true });
  },
);
