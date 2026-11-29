import { approveSupportAccessSchema } from '@northledger/validation';
import { dbCall } from '@/server/api/db';
import { withWorkspace } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { idParam, parseJson } from '@/server/api/validate';

/** The Owner lets support in for 5 minutes to 8 hours. The database re-checks the role and that the request is still open. */
export const POST = withWorkspace(
  { capability: 'security.manage' },
  async (request, ctx, params) => {
    const body = await parseJson(request, approveSupportAccessSchema);
    await dbCall(
      ctx.supabase.rpc('approve_support_access', {
        p_grant_id: idParam(params, 'grantId'),
        p_duration_minutes: body.minutes,
      }),
    );
    return json({ ok: true });
  },
);
