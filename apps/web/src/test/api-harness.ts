import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { createServerClient } from '@supabase/ssr';
import type { RouteHandler } from '@/server/api/guards';

const PASSWORD = 'correct horse battery staple 42';
const url = () => process.env.NEXT_PUBLIC_SUPABASE_URL!;
const pub = () => process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;

export const admin = (): SupabaseClient =>
  createClient(url(), process.env.SUPABASE_SECRET_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

export interface TestUser {
  id: string;
  email: string;
  token: string;
  client: SupabaseClient;
  cookieHeader: () => Promise<string>;
}

let n = 0;
export async function createUser(label: string): Promise<TestUser> {
  n += 1;
  const email = `${label}-${Date.now().toString(36)}-${n}@example.test`;
  const { data, error } = await admin().auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { full_name: label },
  });
  if (error || !data.user) throw new Error(error?.message);
  const client = createClient(url(), pub(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: s, error: e2 } = await client.auth.signInWithPassword({
    email,
    password: PASSWORD,
  });
  if (e2 || !s.session) throw new Error(e2?.message);
  return {
    id: data.user.id,
    email,
    token: s.session.access_token,
    client,
    // A real browser-style cookie session, produced by @supabase/ssr itself (chunked cookies included).
    cookieHeader: async () => {
      const jar = new Map<string, string>();
      const ssr = createServerClient(url(), pub(), {
        cookies: {
          getAll: () => [...jar.entries()].map(([name, value]) => ({ name, value })),
          setAll: (cs) => cs.forEach(({ name, value }) => jar.set(name, value)),
        },
      });
      const { error: e3 } = await ssr.auth.signInWithPassword({ email, password: PASSWORD });
      if (e3) throw new Error(e3.message);
      return [...jar.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
    },
  };
}

export interface CallOptions {
  token?: string;
  cookie?: string;
  body?: unknown;
  rawBody?: string;
  headers?: Record<string, string>;
  params?: Record<string, string>;
  query?: string;
}

export async function call(
  handler: RouteHandler,
  method: string,
  path: string,
  opts: CallOptions = {},
) {
  const headers: Record<string, string> = { ...opts.headers };
  if (opts.token) headers.authorization = `Bearer ${opts.token}`;
  if (opts.cookie) headers.cookie = opts.cookie;
  if (opts.body !== undefined || opts.rawBody !== undefined)
    headers['content-type'] = 'application/json';
  const res = await handler(
    new Request(`http://localhost:3000/api/v1${path}${opts.query ?? ''}`, {
      method,
      headers,
      body: opts.rawBody ?? (opts.body === undefined ? undefined : JSON.stringify(opts.body)),
    }),
    { params: Promise.resolve(opts.params ?? {}) },
  );
  const text = await res.text();
  let json: unknown;
  try {
    json = text ? JSON.parse(text) : undefined;
  } catch {
    json = text;
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- test helper: response bodies are asserted field by field
  return { status: res.status, json: json as Record<string, any>, headers: res.headers };
}
