import { mkdirSync, writeFileSync } from 'node:fs';
import { createServerClient } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';
import { stack } from './stack';

/**
 * Creates two REAL users on the local Supabase stack and saves their browser sessions for the authenticated specs:
 *  - owner: has a workspace and a corporation (the app shell, team and security pages)
 *  - fresh: confirmed but has nothing yet (the onboarding page)
 * Nothing is mocked: the sessions are produced by @supabase/ssr exactly as the app's own login does.
 */
const PASSWORD = 'correct horse battery staple 42';

async function sessionCookies(email: string) {
  const s = stack();
  const jar = new Map<string, string>();
  const ssr = createServerClient(s.apiUrl, s.publishableKey, {
    cookies: {
      getAll: () => [...jar.entries()].map(([name, value]) => ({ name, value })),
      setAll: (list) => list.forEach(({ name, value }) => jar.set(name, value)),
    },
  });
  const { error } = await ssr.auth.signInWithPassword({ email, password: PASSWORD });
  if (error) throw new Error(`e2e sign-in failed: ${error.message}`);
  return [...jar.entries()].map(([name, value]) => ({
    name,
    value,
    domain: 'localhost',
    path: '/',
    expires: -1,
    httpOnly: false,
    secure: false,
    sameSite: 'Lax' as const,
  }));
}

export default async function globalSetup() {
  const s = stack();
  const admin = createClient(s.apiUrl, s.secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const run = Date.now().toString(36);
  mkdirSync(new URL('./.auth/', import.meta.url), { recursive: true });

  for (const kind of ['owner', 'fresh'] as const) {
    const email = `e2e-${kind}-${run}@example.test`;
    const { error } = await admin.auth.admin.createUser({
      email,
      password: PASSWORD,
      email_confirm: true,
      user_metadata: { full_name: `E2E ${kind}` },
    });
    if (error) throw new Error(`e2e createUser failed: ${error.message}`);
    if (kind === 'owner') {
      const c = createClient(s.apiUrl, s.publishableKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      await c.auth.signInWithPassword({ email, password: PASSWORD });
      const ws = await c.rpc('create_workspace', { p_name: 'E2E Workspace' });
      if (ws.error) throw new Error(ws.error.message);
      const corp = await c.rpc('create_corporation', {
        p_workspace_id: ws.data,
        p_legal_name: 'E2E Corporation Inc.',
      });
      if (corp.error) throw new Error(corp.error.message);
    }
    const cookies = await sessionCookies(email);
    writeFileSync(
      new URL(`./.auth/${kind}.json`, import.meta.url),
      JSON.stringify({ cookies, origins: [] }),
    );
  }
}
