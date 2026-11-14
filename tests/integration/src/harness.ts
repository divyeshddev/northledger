import { randomBytes, createHmac } from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import pg from 'pg';
import { stackEnv } from './env';

const PASSWORD = 'correct horse battery staple 42';

export function adminClient(): SupabaseClient {
  const e = stackEnv();
  return createClient(e.apiUrl, e.secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function anonClient(): SupabaseClient {
  const e = stackEnv();
  return createClient(e.apiUrl, e.publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export interface TestUser {
  /** Set by upgradeToAal2: the enrolled authenticator, so a later session can complete the TOTP step. */
  factor?: { id: string; secret: string };
  id: string;
  email: string;
  client: SupabaseClient;
  accessToken: string;
}

const uniq = () => randomBytes(4).toString('hex');

/** A real user with a confirmed email and a real password session (created through the Auth admin API). */
export async function createUser(
  label: string,
  opts: { confirmed?: boolean } = {},
): Promise<TestUser> {
  const email = `${label}-${uniq()}@example.test`;
  const admin = adminClient();
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: opts.confirmed ?? true,
    user_metadata: { full_name: label },
  });
  if (error || !data.user) throw new Error(`createUser failed: ${error?.message}`);
  const client = anonClient();
  const { data: s, error: e2 } = await client.auth.signInWithPassword({
    email,
    password: PASSWORD,
  });
  if (e2 || !s.session) throw new Error(`signIn failed: ${e2?.message}`);
  return { id: data.user.id, email, client, accessToken: s.session.access_token };
}

/** A fresh client for the same user (a new sign-in, e.g. after MFA). */
export async function signInAgain(u: TestUser): Promise<TestUser> {
  const client = anonClient();
  const { data, error } = await client.auth.signInWithPassword({
    email: u.email,
    password: PASSWORD,
  });
  if (error || !data.session) throw new Error(`signIn failed: ${error?.message}`);
  return { ...u, client, accessToken: data.session.access_token };
}

export async function db<T>(fn: (c: pg.Client) => Promise<T>): Promise<T> {
  const c = new pg.Client({ connectionString: stackEnv().dbUrl });
  await c.connect();
  try {
    return await fn(c);
  } finally {
    await c.end();
  }
}

/** RFC 6238 TOTP (SHA-1, 6 digits, 30 s) for the authenticator-app factor. */
export function totp(secretBase32: string, at = Date.now()): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const ch of secretBase32.replace(/=+$/, '').toUpperCase())
    bits += alphabet.indexOf(ch).toString(2).padStart(5, '0');
  const bytes = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 1000 / 30)));
  const h = createHmac('sha1', bytes).update(counter).digest();
  const o = h[h.length - 1]! & 0xf;
  const code = ((h[o]! & 0x7f) << 24) | (h[o + 1]! << 16) | (h[o + 2]! << 8) | h[o + 3]!;
  return String(code % 1_000_000).padStart(6, '0');
}

/** Enrols a TOTP factor and returns a new aal2 session. */
export async function upgradeToAal2(u: TestUser): Promise<TestUser> {
  const { data: f, error } = await u.client.auth.mfa.enroll({
    factorType: 'totp',
    friendlyName: 'test',
  });
  if (error || !f) throw new Error(`mfa enroll failed: ${error?.message}`);
  const secret = f.totp.secret;
  const { error: e2 } = await u.client.auth.mfa.challengeAndVerify({
    factorId: f.id,
    code: totp(secret),
  });
  if (e2) throw new Error(`mfa verify failed: ${e2.message}`);
  const { data: s } = await u.client.auth.getSession();
  return { ...u, accessToken: s.session!.access_token, factor: { id: f.id, secret } };
}

/** A brand-new password sign-in followed by the TOTP step (an aal2 session with the already-enrolled factor). */
export async function signInWithTotp(u: TestUser): Promise<TestUser> {
  const again = await signInAgain(u);
  const { error } = await again.client.auth.mfa.challengeAndVerify({
    factorId: u.factor!.id,
    code: totp(u.factor!.secret),
  });
  if (error) throw new Error(`mfa verify failed: ${error.message}`);
  const { data } = await again.client.auth.getSession();
  return { ...again, accessToken: data.session!.access_token };
}

/** Moves a factor's first successful verification into the past (the tests cannot wait 24 hours). */
export async function backdateFactor(factorId: string, interval = '2 days'): Promise<void> {
  await db((c) =>
    c.query(
      `update auth.mfa_challenges set verified_at = now() - $1::interval where factor_id = $2 and verified_at is not null`,
      [interval, factorId],
    ),
  );
}

/** Waits for a message to `to` in Mailpit whose subject matches. */
export async function waitForMail(
  to: string,
  subject: RegExp,
  ms = 15000,
): Promise<string | undefined> {
  const base = stackEnv().mailpitUrl || 'http://127.0.0.1:54424';
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const list = (await (await fetch(`${base}/api/v1/messages`)).json()) as {
      messages: { Subject: string; To: { Address: string }[] }[];
    };
    const m = list.messages.find(
      (x) => x.To.some((t) => t.Address === to) && subject.test(x.Subject),
    );
    if (m) return m.Subject;
    await sleep(500);
  }
  return undefined;
}

export function jwtPayload(token: string): Record<string, unknown> {
  return JSON.parse(Buffer.from(token.split('.')[1]!, 'base64url').toString('utf8')) as Record<
    string,
    unknown
  >;
}

export interface World {
  alice: TestUser; // owner of workspace A
  bob: TestUser; // owner of workspace B
  wsA: string;
  wsB: string;
  corpA: string;
  corpB: string;
}

/** Two independent tenants, built through the real RPCs with real sessions. */
export async function buildTwoTenants(): Promise<World> {
  const [alice, bob] = await Promise.all([createUser('alice'), createUser('bob')]);
  const mk = async (u: TestUser, name: string) => {
    const ws = await u.client.rpc('create_workspace', { p_name: name });
    if (ws.error) throw new Error(`create_workspace: ${ws.error.message}`);
    const corp = await u.client.rpc('create_corporation', {
      p_workspace_id: ws.data,
      p_legal_name: `${name} Corp`,
    });
    if (corp.error) throw new Error(`create_corporation: ${corp.error.message}`);
    return { ws: ws.data as string, corp: corp.data as string };
  };
  const [a, b] = await Promise.all([mk(alice, 'Workspace A'), mk(bob, 'Workspace B')]);
  return { alice, bob, wsA: a.ws, wsB: b.ws, corpA: a.corp, corpB: b.corp };
}

/** Invite by email and accept with the invited user's session (the full real flow). */
export async function inviteAndAccept(
  inviter: TestUser,
  workspaceId: string,
  invitee: TestUser,
  role: 'admin' | 'bookkeeper' | 'accountant' | 'viewer',
  scope: 'all' | 'selected' = 'all',
  corporationIds: string[] | null = null,
): Promise<void> {
  const inv = await inviter.client.rpc('invite_member', {
    p_workspace_id: workspaceId,
    p_email: invitee.email,
    p_role: role,
    p_corporation_scope: scope,
    p_corporation_ids: corporationIds,
  });
  if (inv.error) throw new Error(`invite_member: ${inv.error.message}`);
  const token = (inv.data as { token: string }[])[0]!.token;
  const acc = await invitee.client.rpc('accept_invitation', { p_token: token });
  if (acc.error) throw new Error(`accept_invitation: ${acc.error.message}`);
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
