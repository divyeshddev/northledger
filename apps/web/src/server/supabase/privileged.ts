import 'server-only';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from './database.types';
import { supabaseSecretKey, supabaseUrl } from './env';

/**
 * The ONLY place the secret key is used. Importing this module is restricted by ESLint (no-restricted-imports in
 * eslint.config.mjs) to the files listed there: signed-URL issuing after a tenant check, the rate limiter and workflow
 * calls that take the actor as a parameter. The key never reaches a client bundle (scripts/check-client-bundle.mjs).
 * The secret key has no table privilege: it can only call workflow.* functions and Storage.
 */
let client: SupabaseClient<Database> | undefined;

export function privilegedClient(): SupabaseClient<Database> {
  client ??= createClient<Database>(supabaseUrl(), supabaseSecretKey(), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return client;
}
