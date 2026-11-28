import { inviteMemberSchema } from '@northledger/validation';
import { dbCall } from '@/server/api/db';
import { withWorkspace } from '@/server/api/guards';
import { RATES } from '@/server/api/rate-limit';
import { json } from '@/server/api/respond';
import { assertEntitlement } from '@/server/billing/entitlement';
import { parseJson } from '@/server/api/validate';

export const GET = withWorkspace({ capability: 'member.read' }, async (_request, ctx) => {
  const rows = await dbCall(
    ctx.supabase
      .from('invitations')
      .select('id, email, role, corporation_scope, status, expires_at, created_at')
      .eq('workspace_id', ctx.workspaceId)
      .order('created_at', { ascending: false })
      .limit(100),
  );
  return json({ items: rows });
});

/**
 * Creates an invitation. The one-time token is returned in this response ONLY so the caller can deliver it; it is never
 * stored in readable form and never logged. Email delivery arrives with Phase 7 (Resend); until then the inviter shares
 * the link, and acceptance still requires the invited address to be the verified sign-in email.
 */
export const POST = withWorkspace(
  { capability: ['member.manage', 'member.manage_limited'], rate: RATES.invite, rateKey: 'invite' },
  async (request, ctx) => {
    const b = await parseJson(request, inviteMemberSchema);
    await assertEntitlement(ctx.workspaceId, { kind: 'seat', role: b.role });
    const rows = await dbCall(
      ctx.supabase.rpc('invite_member', {
        p_workspace_id: ctx.workspaceId,
        p_email: b.email,
        p_role: b.role,
        p_corporation_scope: b.corporationScope,
        p_corporation_ids: b.corporationIds,
      }),
    );
    const r = rows[0]!;
    return json({ id: r.invitation_id, token: r.token, expiresAt: r.expires_at }, { status: 201 });
  },
);
