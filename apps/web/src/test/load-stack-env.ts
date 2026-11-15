import { execFileSync } from 'node:child_process';

/** Points the app's environment at the local Supabase stack (CI sets the NL_* variables; otherwise the CLI reports them). */
if (!process.env.NEXT_PUBLIC_SUPABASE_URL) {
  const url = process.env.NL_SUPABASE_URL;
  let env: { apiUrl: string; publishableKey: string; secretKey: string; dbUrl?: string };
  if (url && process.env.NL_SUPABASE_PUBLISHABLE_KEY && process.env.NL_SUPABASE_SECRET_KEY) {
    env = {
      apiUrl: url,
      publishableKey: process.env.NL_SUPABASE_PUBLISHABLE_KEY,
      secretKey: process.env.NL_SUPABASE_SECRET_KEY,
    };
  } else {
    const out = execFileSync('pnpm', ['exec', 'supabase', 'status', '-o', 'json'], {
      cwd: new URL('../../../../', import.meta.url),
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    const j = JSON.parse(out.slice(out.indexOf('{'))) as Record<string, string>;
    env = {
      apiUrl: j.API_URL!,
      publishableKey: j.PUBLISHABLE_KEY!,
      secretKey: j.SECRET_KEY!,
      dbUrl: j.DB_URL,
    };
  }
  process.env.NEXT_PUBLIC_SUPABASE_URL = env.apiUrl;
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = env.publishableKey;
  process.env.SUPABASE_SECRET_KEY = env.secretKey;
  if (env.dbUrl) process.env.NL_DB_URL ??= env.dbUrl;
}
