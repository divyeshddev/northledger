// Spikes 1, 4, 7 and the claim plumbing, over HTTP against the real local stack:
//  (1) which schemas the Data API exposes, (4) auth.uid() under the secret key, (7) JWT signing keys,
//  and that PostgREST populates the claims our helpers read (private.current_user_id()).
import { describe, expect, it } from 'vitest';
import { adminClient, anonClient, createUser, jwtPayload } from './harness';
import { stackEnv } from './env';

const env = stackEnv();

describe('Data API exposure (spike 1)', () => {
  it('exposes exactly the schemas SCHEMA §1.1 lists for this phase: public and workflow', async () => {
    const res = await fetch(`${env.apiUrl}/rest/v1/`, {
      headers: { apikey: env.publishableKey, 'Accept-Profile': 'no_such_schema_zz' },
    });
    expect(res.status).toBe(406);
    // PostgREST names the exposed schemas in `hint` (older versions: in `message`).
    const body = (await res.json()) as { code: string; hint?: string; message: string };
    expect(body.code).toBe('PGRST106');
    const text = body.hint ?? body.message;
    const listed = text
      .replace(/^.*following( schemas are exposed)?:\s*/, '')
      .split(',')
      .map((s) => s.trim())
      .sort();
    expect(listed).toEqual(['public', 'workflow']);
  });

  it.each([
    'private',
    'ref',
    'audit',
    'platform',
    'ops',
    'ledger',
    'storage',
    'auth',
    'graphql_public',
    'extensions',
  ])('schema %s is not reachable through the Data API', async (schema) => {
    const res = await fetch(`${env.apiUrl}/rest/v1/`, {
      headers: { apikey: env.publishableKey, 'Accept-Profile': schema },
    });
    expect(res.status).toBe(406);
  });
});

describe('JWT signing keys (spike 7, local stack only)', () => {
  it('signs sessions with an asymmetric key published at the JWKS endpoint', async () => {
    const u = await createUser('jwt');
    const header = JSON.parse(
      Buffer.from(u.accessToken.split('.')[0]!, 'base64url').toString('utf8'),
    ) as { alg: string; kid: string };
    expect(header.alg).toBe('ES256');
    const jwks = (await (await fetch(`${env.apiUrl}/auth/v1/.well-known/jwks.json`)).json()) as {
      keys: { kid: string; alg: string }[];
    };
    expect(jwks.keys.map((k) => k.kid)).toContain(header.kid);
  });
});

describe('claims reach the database through PostgREST (not only through hand-set pgTAP claims)', () => {
  it('a user JWT yields the same id in private.current_user_id(): create_workspace makes this user the owner', async () => {
    const u = await createUser('claims');
    const ws = await u.client.rpc('create_workspace', { p_name: 'Claims Co' });
    expect(ws.error).toBeNull();
    const rows = await u.client.from('workspace_members').select('user_id, role');
    expect(rows.data).toEqual([{ user_id: u.id, role: 'owner' }]);
  });

  it('the aal claim is read from the verified JWT', async () => {
    const u = await createUser('aal');
    expect(jwtPayload(u.accessToken).aal).toBe('aal1');
  });
});

describe('the secret key (spike 4)', () => {
  const svc = adminClient();

  it('has no table access at all', async () => {
    for (const t of [
      'workspaces',
      'corporations',
      'documents',
      'workspace_members',
      'corporation_members',
      'invitations',
    ]) {
      const r = await svc.from(t).select('*').limit(1);
      expect(r.error?.code, t).toBe('42501');
    }
  });

  it('cannot call user RPCs: the actor would be NULL (auth.uid() is null under the secret key)', async () => {
    const r = await svc.rpc('create_workspace', { p_name: 'Nope' });
    expect(r.error?.code).toBe('42501');
  });

  it('can call workflow.* functions, which take the actor as a parameter and re-verify it', async () => {
    const r = await svc
      .schema('workflow')
      .rpc('rate_limit_hit', { p_key: `spike4:${Date.now()}`, p_limit: 1, p_window_seconds: 60 });
    expect(r.error).toBeNull();
    expect(r.data).toBe(true);
    const bad = await svc.schema('workflow').rpc('finalize_document', {
      p_actor_user_id: '00000000-0000-4000-8000-000000000001',
      p_corporation_id: '00000000-0000-4000-8000-000000000002',
      p_document_id: '00000000-0000-4000-8000-000000000003',
      p_accepted: true,
    });
    expect(bad.error?.code).toBe('P0002');
  });

  it('a user session cannot call workflow.*', async () => {
    const u = await createUser('wf');
    const r = await u.client
      .schema('workflow')
      .rpc('rate_limit_hit', { p_key: 'x', p_limit: 5, p_window_seconds: 60 });
    expect(r.error?.code).toBe('42501');
  });

  it('anon can neither read nor call anything', async () => {
    const a = anonClient();
    expect((await a.from('workspaces').select('*')).error?.code).toBe('42501');
    expect((await a.rpc('create_workspace', { p_name: 'x' })).error?.code).toBe('42501');
    expect(
      (
        await a
          .schema('workflow')
          .rpc('rate_limit_hit', { p_key: 'x', p_limit: 5, p_window_seconds: 60 })
      ).error?.code,
    ).toBe('42501');
  });
});

describe('sign-up requires a verified email', () => {
  it('an unconfirmed sign-up gets no session and cannot sign in', async () => {
    const email = `unconfirmed-${Date.now()}@example.test`;
    const c = anonClient();
    const { data, error } = await c.auth.signUp({
      email,
      password: 'correct horse battery staple 42',
    });
    expect(error).toBeNull();
    expect(data.session).toBeNull();
    expect(data.user?.email_confirmed_at ?? null).toBeNull();
    const si = await anonClient().auth.signInWithPassword({
      email,
      password: 'correct horse battery staple 42',
    });
    expect(si.error?.message.toLowerCase()).toContain('confirm');
  });

  it('a password shorter than 12 characters is refused', async () => {
    const { error } = await anonClient().auth.signUp({
      email: `short-${Date.now()}@example.test`,
      password: 'short-pw-1',
    });
    expect(error).not.toBeNull();
  });
});
