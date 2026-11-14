import { acceptInvitationSchema } from '@northledger/validation';
import { dbCall } from '@/server/api/db';
import { withUser } from '@/server/api/guards';
import { RATES } from '@/server/api/rate-limit';
import { json } from '@/server/api/respond';
import { parseJson } from '@/server/api/validate';

/** The invited person is signed in with a verified email that matches the invitation; the database re-checks everything. */
export const POST = withUser(
  { rate: RATES.acceptInvitation, rateKey: 'accept-invitation' },
  async (request, ctx) => {
    const body = await parseJson(request, acceptInvitationSchema);
    const workspaceId = await dbCall(
      ctx.supabase.rpc('accept_invitation', { p_token: body.token }),
    );
    return json({ workspaceId });
  },
);
