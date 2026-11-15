import { createServerClient } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';
import { stack } from './stack';

/**
 * Builds a corporation with realistic, throw-away data through the app's own /api/v1 (so every rule runs), for screenshots and
 * accessibility checks of pages with content. Nothing here is mocked and nothing touches a hosted project.
 */
const PASSWORD = 'correct horse battery staple 42';
const BASE = `http://localhost:${process.env.NL_E2E_PORT ?? 3100}/api/v1`;

export interface Seeded {
  email: string;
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
  clientId: string;
  contractId: string;
  documentId: string;
  /** Signed-in sessions of two other members of the same workspace. */
  viewer: Seeded['cookies'];
  bookkeeper: Seeded['cookies'];
}

export async function seedBusiness(label: string): Promise<Seeded> {
  const s = stack();
  const email = `${label}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}@example.test`;
  const admin = createClient(s.apiUrl, s.secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const made = await admin.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { full_name: 'Morgan Contractor' },
  });
  if (made.error) throw new Error(made.error.message);
  const c = createClient(s.apiUrl, s.publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const signed = await c.auth.signInWithPassword({ email, password: PASSWORD });
  const token = signed.data.session!.access_token;
  const ws = await c.rpc('create_workspace', { p_name: 'Morgan Consulting' });
  if (ws.error) throw new Error(ws.error.message);
  const corp = await c.rpc('create_corporation', {
    p_workspace_id: ws.data!,
    p_legal_name: 'Morgan Consulting Inc.',
    p_operating_name: 'Morgan Consulting',
    p_fiscal_year_end_month: 12,
    p_fiscal_year_end_day: 31,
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

  await api('PATCH', '', {
    addressLine1: '200 Bay Street',
    city: 'Toronto',
    postalCode: 'M5J 2J2',
    industry: 'Software consulting',
    website: 'https://morgan.example.test',
  });
  await api('POST', '/gst-registrations', {
    registered: true,
    gstHstNumber: '123456789RT0001',
    filingFrequency: 'quarterly',
    effectiveFrom: '2026-01-01',
  });
  await api('POST', '/gst-methods', { method: 'regular', effectiveFrom: '2026-01-01' });
  await api('POST', '/gst-methods', { method: 'quick', effectiveFrom: '2026-04-01' });
  await api('POST', '/payroll-settings', {
    payrollAccountStatus: 'not_applicable',
    effectiveFrom: '2026-01-01',
  });
  const bank = await api<{ id: string }>('POST', '/bank-accounts', {
    name: 'Business chequing',
    accountType: 'chequing',
    institution: 'RBC',
    lastFour: '4821',
  });
  await api('POST', '/bank-accounts', {
    name: 'Business Visa',
    accountType: 'credit_card',
    institution: 'TD',
    lastFour: '0042',
  });
  const sh = await api<{ id: string }>('POST', '/shareholders', {
    name: 'Morgan Contractor',
    holding: {
      shareClass: 'Common',
      isVoting: true,
      ownershipPercentage: '60',
      effectiveFrom: '2026-01-01',
    },
  });
  await api('POST', '/shareholders', {
    name: 'Jordan Partner',
    holding: {
      shareClass: 'Common',
      isVoting: true,
      ownershipPercentage: '40',
      effectiveFrom: '2026-01-01',
    },
  });
  await api('POST', `/shareholders/${sh.id}/holdings`, {
    shareClass: 'Common',
    isVoting: true,
    ownershipPercentage: '55',
    effectiveFrom: '2026-07-01',
  });
  await api('PUT', '/opening-balances', {
    asOfDate: '2026-01-01',
    deferredToAccountant: false,
    lines: [
      { lineType: 'bank_balance', amount: '12450.75', bankAccountId: bank.id },
      { lineType: 'receivables', amount: '3200.00' },
      { lineType: 'shareholder_loan_owed_to_shareholder', amount: '5000.00', shareholderId: sh.id },
    ],
  });

  const north = await api<{ id: string }>('POST', '/clients', {
    name: 'Northwind Traders',
    companyName: 'Northwind Traders Ltd.',
    email: 'ap@northwind.example.test',
    phone: '416-555-0100',
    billingAddressLine1: '1 Harbour Sq',
    billingCity: 'Toronto',
    billingRegion: 'ON',
    billingPostalCode: 'M5J 1A1',
    paymentTermsDays: 30,
    provinceForTax: 'ON',
    notes: 'Prefers invoices by the 25th.',
    contact: {
      name: 'Pat Payer',
      email: 'pat@northwind.example.test',
      position: 'Accounts payable',
    },
  });
  await api('POST', `/clients/${north.id}/contacts`, {
    name: 'Sam Sponsor',
    email: 'sam@northwind.example.test',
    position: 'Engineering director',
  });
  const contoso = await api<{ id: string }>('POST', '/clients', {
    name: 'Contoso Health',
    paymentTermsDays: 45,
    contact: { name: 'Riley Reviewer', email: 'riley@contoso.example.test' },
  });
  await api('POST', '/clients', { name: 'Fabrikam Studio', provinceForTax: 'QC' });

  const hourly = await api<{ id: string }>('POST', '/contracts', {
    clientId: north.id,
    contractNumber: 'C-0001',
    title: 'Platform engineering',
    contractType: 'hourly',
    billingModel: 'time_hours',
    hourlyRate: '150.00',
    startDate: '2026-01-05',
    endDate: '2027-01-04',
    renewalReminderDays: 30,
    expectedHours: '1200',
    status: 'active',
    billingFrequency: 'monthly',
  });
  const daily = await api<{ id: string }>('POST', '/contracts', {
    clientId: contoso.id,
    contractNumber: 'C-0002',
    title: 'Security review',
    contractType: 'daily',
    billingModel: 'time_days',
    dailyRate: '1200.00',
    status: 'active',
  });
  await api('POST', '/contracts', {
    clientId: north.id,
    contractNumber: 'C-0003',
    title: 'Data migration',
    contractType: 'fixed',
    billingModel: 'fixed',
    fixedAmount: '18000.00',
    status: 'draft',
  });
  await api('POST', '/contracts', {
    clientId: contoso.id,
    contractNumber: 'C-0004',
    title: 'Support retainer',
    contractType: 'retainer',
    billingModel: 'recurring',
    monthlyRetainer: '2500.00',
    recurringCadence: 'monthly',
    recurringNextDate: '2026-12-01',
    status: 'on_hold',
  });

  // this week's time, in the corporation's timezone
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto' }).format(
    new Date(),
  );
  const [y, m, d] = today.split('-').map(Number) as [number, number, number];
  const dt = new Date(Date.UTC(y, m - 1, d));
  const monday = new Date(dt.getTime() - ((dt.getUTCDay() + 6) % 7) * 86400_000);
  const day = (i: number) => new Date(monday.getTime() + i * 86400_000).toISOString().slice(0, 10);
  for (const [i, q, desc] of [
    [0, '7.5', 'API design'],
    [1, '8', 'Build'],
    [2, '6.25', 'Review and release'],
    [3, '4', 'Pairing'],
  ] as const)
    await api('POST', '/time-entries', {
      contractId: hourly.id,
      date: day(i),
      quantity: q,
      unit: 'hours',
      description: desc,
      clientRequestId: crypto.randomUUID(),
    });
  await api('POST', '/time-entries', {
    contractId: daily.id,
    date: day(1),
    quantity: '1',
    unit: 'days',
    description: 'Threat modelling workshop',
  });
  await api('POST', '/time-entries', {
    contractId: hourly.id,
    date: day(2),
    quantity: '1.5',
    unit: 'hours',
    billable: false,
    description: 'Internal meeting',
  });

  await api('POST', '/suppliers', {
    name: 'Staples Canada',
    taxNumber: '123456789RT0001',
    email: 'orders@staples.example.test',
  });
  await api('POST', '/suppliers', { name: 'Hover Domains', website: 'https://hover.example.test' });
  await api('POST', '/suppliers', { name: 'Co-working Collective', phone: '416-555-0199' });

  const pdf = Buffer.from(
    '%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n',
  );
  let documentId = '';
  for (const [name, type] of [
    ['northwind-statement-of-work.pdf', 'contract'],
    ['office-insurance-2026.pdf', 'insurance'],
    ['bank-statement-october.pdf', 'bank_statement'],
  ] as const) {
    const created = await api<{ id: string; upload: { path: string; token: string } }>(
      'POST',
      '/documents',
      {
        fileName: name,
        contentType: 'application/pdf',
        fileSize: pdf.length,
        documentType: type,
        isSensitive: false,
      },
    );
    const up = await c.storage
      .from('documents')
      .uploadToSignedUrl(
        created.upload.path,
        created.upload.token,
        new Blob([pdf], { type: 'application/pdf' }),
        { contentType: 'application/pdf' },
      );
    if (up.error) throw new Error(up.error.message);
    await api('POST', `/documents/${created.id}/finalize`);
    await api('PATCH', `/documents/${created.id}`, {
      tags: type === 'contract' ? ['northwind', '2026'] : ['2026'],
      description: `${name} (sample)`,
    });
    if (!documentId) {
      documentId = created.id;
      await api('POST', `/clients/${north.id}/documents`, { documentId });
      await api('POST', `/contracts/${hourly.id}/documents`, { documentId });
    }
  }

  async function sessionFor(address: string) {
    const jar = new Map<string, string>();
    const ssr = createServerClient(s.apiUrl, s.publishableKey, {
      cookies: {
        getAll: () => [...jar.entries()].map(([name, value]) => ({ name, value })),
        setAll: (list) => list.forEach(({ name, value }) => jar.set(name, value)),
      },
    });
    const { error } = await ssr.auth.signInWithPassword({ email: address, password: PASSWORD });
    if (error) throw new Error(error.message);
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

  // two more members of the workspace, to look at the pages as a Viewer and as a Bookkeeper
  async function member(role: 'viewer' | 'bookkeeper') {
    const address = `${label}-${role}-${Math.random().toString(36).slice(2, 8)}@example.test`;
    const u = await admin.auth.admin.createUser({
      email: address,
      password: PASSWORD,
      email_confirm: true,
    });
    if (u.error) throw new Error(u.error.message);
    const mc = createClient(s.apiUrl, s.publishableKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const si = await mc.auth.signInWithPassword({ email: address, password: PASSWORD });
    const inv = await fetch(`${BASE}/workspaces/${ws.data}/invitations`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ email: address, role }),
    });
    const invJson = (await inv.json()) as { token: string };
    const acc = await fetch(`${BASE}/invitations/accept`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${si.data.session!.access_token}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ token: invJson.token }),
    });
    if (!acc.ok) throw new Error(`accept ${role}: ${acc.status}`);
    return sessionFor(address);
  }
  const viewer = await member('viewer');
  const bookkeeper = await member('bookkeeper');

  const cookies = await sessionFor(email);
  return {
    email,
    cookies,
    corporationId,
    clientId: north.id,
    contractId: hourly.id,
    documentId,
    viewer,
    bookkeeper,
  };
}
