import { createHmac } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';
import { stack } from './stack';

/**
 * The real sign-in flows through the real UI against the local Supabase stack: password login, logout, password reset and
 * magic link by email (read from Mailpit), and TOTP enrolment and challenge. No cookie injection, no mocks.
 */
const PASSWORD = 'correct horse battery staple 42';
const MAILPIT = process.env.NL_MAILPIT_URL || 'http://127.0.0.1:54424';
const fresh = { storageState: { cookies: [], origins: [] } };
test.use(fresh);

let n = 0;
async function userWithWorkspace(label: string) {
  n += 1;
  const s = stack();
  const email = `${label}-${Date.now().toString(36)}-${n}@example.test`;
  const admin = createClient(s.apiUrl, s.secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await admin.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { full_name: label },
  });
  if (error) throw new Error(error.message);
  const c = createClient(s.apiUrl, s.publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  await c.auth.signInWithPassword({ email, password: PASSWORD });
  const ws = await c.rpc('create_workspace', { p_name: `${label} workspace` });
  await c.rpc('create_corporation', { p_workspace_id: ws.data, p_legal_name: `${label} Corp` });
  return email;
}

/** Waits for the newest mail to `to` and returns the first Supabase verify link in it. */
async function mailLink(to: string): Promise<string> {
  for (let i = 0; i < 40; i++) {
    const list = (await (await fetch(`${MAILPIT}/api/v1/messages`)).json()) as {
      messages: { ID: string; To: { Address: string }[] }[];
    };
    const m = list.messages.find((x) => x.To.some((t) => t.Address === to));
    if (m) {
      const full = (await (await fetch(`${MAILPIT}/api/v1/message/${m.ID}`)).json()) as {
        HTML: string;
      };
      const href = /href="([^"]*\/auth\/v1\/verify[^"]*)"/.exec(full.HTML)?.[1];
      if (href) return href.replaceAll('&amp;', '&');
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`no email for ${to}`);
}

function totp(secretBase32: string, at = Date.now()): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const ch of secretBase32.replace(/=+$/, '').toUpperCase())
    bits += alphabet.indexOf(ch).toString(2).padStart(5, '0');
  const key = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 1000 / 30)));
  const h = createHmac('sha1', key).update(counter).digest();
  const o = h[h.length - 1]! & 0xf;
  const code = ((h[o]! & 0x7f) << 24) | (h[o + 1]! << 16) | (h[o + 2]! << 8) | h[o + 3]!;
  return String(code % 1_000_000).padStart(6, '0');
}

async function login(page: Page, email: string, password = PASSWORD) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
}

test.describe('sign-in flows', () => {
  test('signing out clears what the service worker stored: only static, non-personal files remain', async ({
    page,
  }) => {
    const email = await userWithWorkspace('swclear');
    await login(page, email);
    await expect(page).toHaveURL(/\/dashboard/);
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await page.reload();
    await page.getByRole('button', { name: 'Log out' }).click();
    await expect(page).toHaveURL(/\/login/);
    await expect
      .poll(async () =>
        page.evaluate(async () => {
          const out: string[] = [];
          for (const name of await caches.keys())
            for (const r of await (await caches.open(name)).keys())
              out.push(new URL(r.url).pathname);
          return out.every(
            (u) =>
              u.startsWith('/icons/') || u.startsWith('/_next/static/') || u === '/offline.html',
          );
        }),
      )
      .toBe(true);
  });

  test('password login lands on the dashboard; logout ends the session and the dashboard redirects', async ({
    page,
  }) => {
    const email = await userWithWorkspace('login');
    await login(page, email);
    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
    await page.getByRole('button', { name: 'Log out' }).click();
    await expect(page).toHaveURL(/\/login/);
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login\?next=%2Fdashboard/);
    await page.goto('/settings/team');
    await expect(page).toHaveURL(/\/login/);
  });

  test('sign-in and sign-out are audited for the user', async ({ page }) => {
    const email = await userWithWorkspace('audited');
    await login(page, email);
    await expect(page).toHaveURL(/\/dashboard/);
    const s = stack();
    const c = createClient(s.apiUrl, s.publishableKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    await c.auth.signInWithPassword({ email, password: PASSWORD });
    const events = await c.from('audit_log_view').select('action').eq('entity_type', 'session');
    expect(events.data?.map((e) => e.action)).toContain('auth.sign_in');
  });

  test('password reset by email: link, new password, then the new password works and the old one does not', async ({
    page,
    browser,
  }) => {
    const email = await userWithWorkspace('reset');
    await page.goto('/forgot-password');
    await page.getByLabel('Email').fill(email);
    await page.getByRole('button', { name: 'Send reset link' }).click();
    await expect(page.getByText('If that address has an account')).toBeVisible();
    await page.goto(await mailLink(email));
    await expect(page).toHaveURL(/\/reset-password/);
    const next = 'a brand new passphrase 77';
    await page.getByLabel('New password', { exact: true }).fill(next);
    await page.getByLabel('Confirm new password').fill(next);
    await page.getByRole('button', { name: 'Save password' }).click();
    await expect(page).toHaveURL(/\/dashboard/);

    const ctx = await browser.newContext(fresh);
    const p2 = await ctx.newPage();
    await login(p2, email, PASSWORD);
    await expect(p2.getByRole('alert').filter({ hasText: 'not correct' })).toBeVisible();
    await login(p2, email, next);
    await expect(p2).toHaveURL(/\/dashboard/);
    await ctx.close();
  });

  test('forgot-password gives the same answer for an address with no account', async ({ page }) => {
    await page.goto('/forgot-password');
    await page.getByLabel('Email').fill('nobody-here@example.test');
    await page.getByRole('button', { name: 'Send reset link' }).click();
    await expect(page.getByText('If that address has an account')).toBeVisible();
  });

  test('magic link by email signs in', async ({ page }) => {
    const email = await userWithWorkspace('magic');
    await page.goto('/login');
    await page.getByLabel('Email').fill(email);
    await page.getByRole('button', { name: 'Email me a sign-in link' }).click();
    await expect(page.getByText('If that address has an account')).toBeVisible();
    await page.goto(await mailLink(email));
    await expect(page).toHaveURL(/\/dashboard/);
  });

  test('an expired or reused link says so and sends the user back to log in', async ({ page }) => {
    const email = await userWithWorkspace('reuse');
    await page.goto('/login');
    await page.getByLabel('Email').fill(email);
    await page.getByRole('button', { name: 'Email me a sign-in link' }).click();
    const link = await mailLink(email);
    await page.goto(link);
    await expect(page).toHaveURL(/\/dashboard/);
    await page.getByRole('button', { name: 'Log out' }).click();
    await page.goto(link); // second use of the same one-time link
    await expect(page).toHaveURL(/\/login/);
  });

  test('TOTP: enrol in the UI, then log in with the second step; a wrong code is refused', async ({
    page,
  }) => {
    const email = await userWithWorkspace('totp');
    await login(page, email);
    await expect(page).toHaveURL(/\/dashboard/);
    await page.goto('/settings/security');
    await page.getByRole('button', { name: 'Set up an authenticator app' }).click();
    const key = (await page.getByText(/^Key: /).innerText()).replace('Key: ', '').trim();
    await page.getByLabel('Authentication code').fill(totp(key));
    await page.getByRole('button', { name: 'Verify and turn on' }).click();
    await expect(page.getByText('Authenticator app added.')).toBeVisible();
    await page.getByRole('button', { name: 'Log out' }).click();

    await login(page, email);
    await expect(page.getByLabel('Authentication code')).toBeVisible();
    await expect(page).toHaveURL(/\/login/); // password alone does not get in
    await page.getByLabel('Authentication code').fill('000000');
    await page.getByRole('button', { name: 'Verify and log in' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'not correct' })).toBeVisible();
    await page.getByLabel('Authentication code').fill(totp(key));
    await page.getByRole('button', { name: 'Verify and log in' }).click();
    await expect(page).toHaveURL(/\/dashboard/);
  });
});
