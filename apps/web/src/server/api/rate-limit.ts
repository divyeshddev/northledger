import { privilegedClient } from '../supabase/privileged';
import { problems } from './problem';

export interface RateSpec {
  /** Calls allowed per window. */
  limit: number;
  windowSeconds: number;
}

export const RATES = {
  read: { limit: 600, windowSeconds: 60 },
  write: { limit: 120, windowSeconds: 60 },
  invite: { limit: 20, windowSeconds: 3600 },
  acceptInvitation: { limit: 10, windowSeconds: 600 },
  authEvent: { limit: 30, windowSeconds: 60 },
  upload: { limit: 60, windowSeconds: 60 },
} as const satisfies Record<string, RateSpec>;

/**
 * Fixed-window limiter backed by Postgres (ops.rate_limits), shared by every serverless instance. Fails closed: if the
 * limiter cannot be reached the request is refused with 503 rather than waved through.
 */
export async function enforceRateLimit(key: string, spec: RateSpec): Promise<void> {
  const { data, error } = await privilegedClient()
    .schema('workflow')
    .rpc('rate_limit_hit', {
      p_key: key.slice(0, 200),
      p_limit: spec.limit,
      p_window_seconds: spec.windowSeconds,
    });
  if (error) throw problems.unavailable();
  if (data !== true) throw problems.rateLimited(spec.windowSeconds);
}
