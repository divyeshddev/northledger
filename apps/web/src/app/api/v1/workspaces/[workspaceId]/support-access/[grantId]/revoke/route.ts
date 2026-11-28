import { dbCall } from '@/server/api/db';
import { withWorkspace } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { idParam } from '@/server/api/validate';

/** Ends a request or an approved access at once. Never blocked by a read-only workspace. */
export const POST = withWorkspace(
  { capability: 'security.revoke' },
  async (_request, ctx, params) => {
    await dbCall(
      ctx.supabase.rpc('revoke_support_access', { p_grant_id: idParam(params, 'grantId') }),
    );
    return json({ ok: true });
  },
);
