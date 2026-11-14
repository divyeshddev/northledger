import { execFileSync } from 'node:child_process';

export interface StackEnv {
  apiUrl: string;
  dbUrl: string;
  publishableKey: string;
  secretKey: string;
  mailpitUrl: string;
}

let cached: StackEnv | undefined;

/**
 * Connection details of the local Supabase stack. Environment variables win (CI can set them); otherwise the Supabase
 * CLI reports them. Local keys are demo keys for the throw-away local stack and are not secrets.
 */
export function stackEnv(): StackEnv {
  if (cached) return cached;
  const fromEnv = {
    apiUrl: process.env.NL_SUPABASE_URL,
    dbUrl: process.env.NL_DB_URL,
    publishableKey: process.env.NL_SUPABASE_PUBLISHABLE_KEY,
    secretKey: process.env.NL_SUPABASE_SECRET_KEY,
  };
  if (fromEnv.apiUrl && fromEnv.dbUrl && fromEnv.publishableKey && fromEnv.secretKey) {
    cached = {
      ...(fromEnv as Omit<StackEnv, 'mailpitUrl'>),
      mailpitUrl: process.env.NL_MAILPIT_URL ?? '',
    };
    return cached;
  }
  const out = execFileSync('pnpm', ['exec', 'supabase', 'status', '-o', 'json'], {
    cwd: new URL('../../../', import.meta.url),
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  const json = JSON.parse(out.slice(out.indexOf('{'))) as Record<string, string>;
  cached = {
    apiUrl: json.API_URL!,
    dbUrl: json.DB_URL!,
    publishableKey: json.PUBLISHABLE_KEY ?? json.ANON_KEY!,
    secretKey: json.SECRET_KEY ?? json.SERVICE_ROLE_KEY!,
    mailpitUrl: json.MAILPIT_URL ?? '',
  };
  return cached;
}
