import { createServerClient } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';
import { stack } from './stack';

/**
 * A small corporation for the Phase 5 flows: a fiscal year that started seven months ago (its first two quarters are complete
 * whatever day the suite runs), GST/HST quarterly under the regular method, a bank account, a shareholder and an Ontario client.
 * Everything goes through the app's own /api/v1.
 */
const PASSWORD = 'correct horse battery staple 42';
const BASE = `http://localhost:${process.env.NL_E2E_PORT ?? 3100}/api/v1`;

const iso = (d: Date) => d.toISOString().slice(0, 10);
const plusDays = (d: Date, n: number) => iso(new Date(d.getTime() + n * 86400000));

export interface SeededCompensation {
  cookies: {
    name: string;
    value: string;
    domain: string;
    path: string;
    expires: number;
    httpOnly: boolean;
    secure: boolean;
    sameSite: 'Lax';
  }[];
  corporationId: string;
  q1Start: string;
  q1Dates: { invoice1: string; invoice2: string };
  today: string;
  token: string;
  clientId: string;
}

export async function seedCompensation(
  label: string,
  opts: { quick?: boolean } = {},
): Promise<SeededCompensation> {
  const s = stack();
  const now = new Date();
  const fyEndMonth = ((now.getUTCMonth() + 1 + 4) % 12) + 1;
  const fyEndDay = fyEndMonth === 2 ? 28 : [4, 6, 9, 11].includes(fyEndMonth) ? 30 : 31;
  const startMonth = (fyEndMonth % 12) + 1;
  let startYear = now.getUTCFullYear();
  if (new Date(Date.UTC(startYear, startMonth - 1, 1)) > now) startYear -= 1;
  const q1 = new Date(Date.UTC(startYear, startMonth - 1, 1));

  const email = `${label}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}@example.test`;
  const admin = createClient(s.apiUrl, s.secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const made = await admin.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { full_name: 'Casey Owner' },
  });
  if (made.error) throw new Error(made.error.message);
  const c = createClient(s.apiUrl, s.publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const signed = await c.auth.signInWithPassword({ email, password: PASSWORD });
  const token = signed.data.session!.access_token;
  const ws = await c.rpc('create_workspace', { p_name: 'Casey Consulting' });
  if (ws.error) throw new Error(ws.error.message);
  const corp = await c.rpc('create_corporation', {
    p_workspace_id: ws.data!,
    p_legal_name: 'Casey Consulting Inc.',
    p_operating_name: 'Casey Consulting',
    p_fiscal_year_end_month: fyEndMonth,
    p_fiscal_year_end_day: fyEndDay,
  });
  if (corp.error) throw new Error(corp.error.message);
  const corporationId = corp.data as string;
  const root = `/corporations/${corporationId}`;
  async function api<T = { id: string }>(method: string, path: string, body?: unknown): Promise<T> {
    const r = await fetch(`${BASE}${root}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const j = await r.json();
    if (!r.ok) throw new Error(`${method} ${path} -> ${r.status} ${JSON.stringify(j)}`);
    return j as T;
  }
  await api('POST', '/gst-registrations', {
    registered: true,
    gstHstNumber: '123456789RT0001',
    filingFrequency: 'quarterly',
    effectiveFrom: '2020-01-01',
  });
  if (opts.quick) await api('POST', '/gst-methods', { method: 'quick', effectiveFrom: iso(q1) });
  await api('POST', '/bank-accounts', {
    name: 'Business chequing',
    accountType: 'chequing',
    institution: 'RBC',
    lastFour: '4821',
  });
  await api('POST', '/shareholders', {
    name: 'Casey Owner',
    holding: {
      shareClass: 'Common',
      isVoting: true,
      ownershipPercentage: '100',
      effectiveFrom: '2020-01-01',
    },
  });
  const client = await api<{ id: string }>('POST', '/clients', {
    name: 'Northwind Traders',
    provinceForTax: 'ON',
  });
  const invoice1 = plusDays(q1, 10);
  const invoice2 = plusDays(q1, 20);
  for (const [date, price] of [
    [invoice1, '2000.00'],
    [invoice2, '1000.00'],
  ] as const) {
    const inv = await api<{ id: string }>('POST', '/invoices', {
      clientId: client.id,
      issueDate: date,
      lines: [{ description: 'Consulting', quantity: '1', unitPrice: price, taxCode: 'gst_hst' }],
    });
    await api('POST', `/invoices/${inv.id}/issue`, {});
  }

  const jar = new Map<string, string>();
  const ssr = createServerClient(s.apiUrl, s.publishableKey, {
    cookies: {
      getAll: () => [...jar.entries()].map(([name, value]) => ({ name, value })),
      setAll: (list) => list.forEach(({ name, value }) => jar.set(name, value)),
    },
  });
  const { error } = await ssr.auth.signInWithPassword({ email, password: PASSWORD });
  if (error) throw new Error(error.message);
  const cookies = [...jar.entries()].map(([name, value]) => ({
    name,
    value,
    domain: 'localhost',
    path: '/',
    expires: -1,
    httpOnly: false,
    secure: false,
    sameSite: 'Lax' as const,
  }));
  return {
    cookies,
    corporationId,
    q1Start: iso(q1),
    q1Dates: { invoice1, invoice2 },
    today: iso(now),
    token,
    clientId: client.id,
  };
}
