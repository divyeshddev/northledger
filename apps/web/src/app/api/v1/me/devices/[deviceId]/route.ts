import { withUser } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { idParam } from '@/server/api/validate';
import { workflow } from '@/server/services/workflows';

/** Revokes one of the caller's own devices (sign-out on the device, or removal from another one). 404 when it is not theirs. */
export const DELETE = withUser({}, async (_request, ctx, params) => {
  await workflow('revoke_device', {
    p_actor_user_id: ctx.userId,
    p_device_id: idParam(params, 'deviceId'),
  });
  return json({ ok: true });
});
