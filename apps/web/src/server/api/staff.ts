import 'server-only';
import type { UserContext } from './guards';
import { problems } from './problem';
import { workflow } from '../services/workflows';

/**
 * Platform staff are not tenant members. A caller is staff only when platform.platform_staff says so (checked in the
 * database, never from user metadata) AND the session passed MFA (aal2). Anyone else gets a plain 404: the admin area does
 * not announce itself.
 */
export async function requireStaff(ctx: UserContext): Promise<'support' | 'admin'> {
  if (ctx.aal !== 'aal2') throw problems.notFound();
  return workflow<'support' | 'admin'>('staff_identity', { p_user_id: ctx.userId });
}
