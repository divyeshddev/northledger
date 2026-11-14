/** Supabase connection settings. Names only live in .env.example; values come from the environment. */
function required(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing environment variable ${name}. See .env.example.`);
  return v;
}

export function supabaseUrl(): string {
  return required('NEXT_PUBLIC_SUPABASE_URL');
}

export function supabasePublishableKey(): string {
  return required('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY');
}

/** Server-only. Never import this from code that can reach the browser or the mobile bundle. */
export function supabaseSecretKey(): string {
  return required('SUPABASE_SECRET_KEY');
}
