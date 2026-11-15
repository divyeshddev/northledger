import { updateProfileSchema } from '@northledger/validation';
import { dbCall } from '@/server/api/db';
import { withUser } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { toColumns } from '@/server/api/rows';
import { parseJson } from '@/server/api/validate';
import { loadMe } from '@/server/services/me';

/** The caller's identity and every workspace and corporation they may act in (the app's switcher reads this). */
export const GET = withUser({}, async (_request, ctx) => json(await loadMe(ctx.supabase, ctx)));

/** The caller's own display name and timezone (the only profile columns a user may write). */
export const PATCH = withUser({}, async (request, ctx) => {
  const body = await parseJson(request, updateProfileSchema);
  await dbCall(
    ctx.supabase
      .from('profiles')
      .update(toColumns(body) as never)
      .eq('id', ctx.userId),
  );
  return json({ ok: true });
});
