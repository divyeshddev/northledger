import { authEventSchema } from '@northledger/validation';
import { withUser } from '@/server/api/guards';
import { RATES } from '@/server/api/rate-limit';
import { json } from '@/server/api/respond';
import { parseJson } from '@/server/api/validate';
import { logAuthEvent } from '@/server/services/audit-events';

/** Sign-in and sign-out are recorded for the VERIFIED caller only; the actor is never read from the body. */
export const POST = withUser(
  { rate: RATES.authEvent, rateKey: 'auth-event' },
  async (request, ctx) => {
    const body = await parseJson(request, authEventSchema);
    await logAuthEvent(ctx.userId, body.event);
    return json({ ok: true }, { status: 201 });
  },
);
