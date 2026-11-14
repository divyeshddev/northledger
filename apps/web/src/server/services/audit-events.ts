import { privilegedClient } from '../supabase/privileged';
import { problems } from '../api/problem';

/** Records a sign-in / sign-out event for the VERIFIED caller (the actor is never taken from the request body). */
export async function logAuthEvent(
  userId: string,
  event: 'sign_in' | 'sign_out',
  metadata: Record<string, unknown> = {},
): Promise<void> {
  const { error } = await privilegedClient()
    .schema('workflow')
    .rpc('log_auth_event', {
      p_actor_user_id: userId,
      p_event: event,
      p_metadata: metadata as never,
    });
  if (error) throw problems.internal();
}
