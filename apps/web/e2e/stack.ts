import { execFileSync } from 'node:child_process';

export interface Stack {
  apiUrl: string;
  publishableKey: string;
  secretKey: string;
}

/** Local Supabase stack details: environment first (CI), otherwise the Supabase CLI. */
export function stack(): Stack {
  const apiUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.NL_SUPABASE_URL;
  const publishableKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NL_SUPABASE_PUBLISHABLE_KEY;
  const secretKey = process.env.SUPABASE_SECRET_KEY ?? process.env.NL_SUPABASE_SECRET_KEY;
  if (apiUrl && publishableKey && secretKey) return { apiUrl, publishableKey, secretKey };
  const out = execFileSync('pnpm', ['exec', 'supabase', 'status', '-o', 'json'], {
    cwd: new URL('../../../', import.meta.url),
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  const j = JSON.parse(out.slice(out.indexOf('{'))) as Record<string, string>;
  return { apiUrl: j.API_URL!, publishableKey: j.PUBLISHABLE_KEY!, secretKey: j.SECRET_KEY! };
}
