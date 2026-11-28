import { registerDeviceSchema } from '@northledger/validation';
import { dbCall } from '@/server/api/db';
import { withUser } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { toApi } from '@/server/api/rows';
import { parseJson } from '@/server/api/validate';
import { workflow } from '@/server/services/workflows';

/** The caller's registered devices (own rows by RLS). The push token itself is never returned. */
export const GET = withUser({}, async (_request, ctx) => {
  const rows = await dbCall(
    ctx.supabase
      .from('device_tokens')
      .select('id, platform, device_name, app_version, created_at, last_seen_at, revoked_at')
      .is('revoked_at', null)
      .order('last_seen_at', { ascending: false })
      .limit(50),
  );
  return json({ items: rows.map((r) => toApi(r)) });
});

/** Registers or refreshes this device's push token. Idempotent: the same token returns the same device id. */
export const POST = withUser({}, async (request, ctx) => {
  const b = await parseJson(request, registerDeviceSchema);
  const id = await workflow<string>('register_device', {
    p_actor_user_id: ctx.userId,
    p_platform: b.platform,
    p_token: b.token,
    p_device_name: b.deviceName ?? null,
    p_app_version: b.appVersion ?? null,
  });
  return json({ id }, { status: 201 });
});
