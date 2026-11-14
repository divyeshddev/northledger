import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import type { Database } from './database.types';
import { supabasePublishableKey, supabaseUrl } from './env';

/**
 * Cookie-session client for Server Components and web route handlers. It reads the session cookie that proxy.ts keeps
 * fresh; Server Components cannot write cookies, so refresh is left to the proxy (the setAll no-op is the documented
 * pattern). Always verify with getClaims(), never trust getSession() on the server.
 */
export async function createCookieClient() {
  const store = await cookies();
  return createServerClient<Database>(supabaseUrl(), supabasePublishableKey(), {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          list.forEach(({ name, value, options }) => store.set(name, value, options));
        } catch {
          /* called from a Server Component: the proxy refreshes the session */
        }
      },
    },
  });
}
