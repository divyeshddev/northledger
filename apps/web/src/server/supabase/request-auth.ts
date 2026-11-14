import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { createServerClient, parseCookieHeader } from '@supabase/ssr';
import type { Database } from './database.types';
import { supabasePublishableKey, supabaseUrl } from './env';
import { problems } from '../api/problem';

export interface RequestAuth {
  userId: string;
  email: string | null;
  /** The verified access token (forwarded to the database so Row Level Security applies). */
  accessToken: string;
  /** Bearer token (mobile, scripts) rather than a browser cookie session. */
  usedBearer: boolean;
  /** `aal1` or `aal2`, from the verified claims. */
  aal: string;
  /** User-scoped client: every query runs as this user, under RLS. */
  supabase: SupabaseClient<Database>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function userClient(accessToken: string): SupabaseClient<Database> {
  return createClient<Database>(supabaseUrl(), supabasePublishableKey(), {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

/**
 * Authenticates a request. The token is VERIFIED (`getClaims`: signature against the project's published signing keys,
 * expiry, issuer) and never trusted from a header or a cookie alone. Authorization never reads user metadata: only the
 * verified subject is used, and the tenant is resolved separately from the database (guards.ts).
 */
export async function authenticate(request: Request): Promise<RequestAuth> {
  const header = request.headers.get('authorization');
  let token: string | undefined;
  let usedBearer = false;
  let verifier: SupabaseClient<Database>;

  if (header) {
    const m = /^Bearer\s+([A-Za-z0-9._~+/=-]+)$/.exec(header);
    if (!m) throw problems.unauthenticated();
    token = m[1];
    usedBearer = true;
    verifier = createClient<Database>(supabaseUrl(), supabasePublishableKey(), {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
  } else {
    verifier = createServerClient<Database>(supabaseUrl(), supabasePublishableKey(), {
      cookies: {
        getAll: () =>
          parseCookieHeader(request.headers.get('cookie') ?? '').map((c) => ({
            name: c.name,
            value: c.value ?? '',
          })),
        setAll: () => {
          /* Cookie refresh happens in proxy.ts; route handlers never write session cookies. */
        },
      },
    });
  }

  const { data, error } = await verifier.auth.getClaims(token);
  const claims = data?.claims;
  if (error || !claims) throw problems.unauthenticated();
  if (
    !claims.sub ||
    !UUID.test(claims.sub) ||
    claims.role !== 'authenticated' ||
    claims.is_anonymous === true
  ) {
    throw problems.unauthenticated();
  }
  if (!token) {
    const { data: s } = await verifier.auth.getSession();
    token = s.session?.access_token;
    if (!token) throw problems.unauthenticated();
  }
  return {
    userId: claims.sub,
    email: typeof claims.email === 'string' ? claims.email : null,
    accessToken: token,
    usedBearer,
    aal: typeof claims.aal === 'string' ? claims.aal : 'aal1',
    supabase: userClient(token),
  };
}
