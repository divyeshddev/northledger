import { createClient } from '@supabase/supabase-js';
import { config } from './config';
import { encryptedStore } from './encrypted-store';

/** Supabase Auth only (email and password in v1). The session is stored encrypted; only the publishable key is in the app. */
export const auth = createClient(
  config.supabaseUrl || 'http://localhost',
  config.supabasePublishableKey || 'unset',
  {
    auth: {
      storage: encryptedStore,
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
    },
  },
);

export async function getAccessToken(): Promise<string | undefined> {
  const { data } = await auth.auth.getSession();
  return data.session?.access_token;
}
