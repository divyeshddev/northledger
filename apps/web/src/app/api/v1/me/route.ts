import { withUser } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { loadMe } from '@/server/services/me';

/** The caller's identity and every workspace and corporation they may act in (the app's switcher reads this). */
export const GET = withUser({}, async (_request, ctx) => json(await loadMe(ctx.supabase, ctx)));
