import { createBrowserClient } from '@supabase/ssr';

/** Browser client: publishable key only. The secret key is never available here (scripts/check-client-bundle.mjs). */
export function browserSupabase() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
  );
}
