// @vitest-environment node
// Phase 6 API against the real local stack, through the real route handler: the reports and the dashboard read the same ledger
// and agree with each other; CSV exports are permission-checked and audited; roles and tenants are enforced.
import pg from 'pg';
import { beforeAll, describe, expect, it } from 'vitest';
import { call, createUser, type TestUser } from '@/test/api-harness';
import { POST as createWorkspace } from '@/app/api/v1/workspaces/route';
import { POST as createCorporation } from '@/app/api/v1/workspaces/[workspaceId]/corporations/route';
import { POST as invite } from '@/app/api/v1/workspaces/[workspaceId]/invitations/route';
import { POST as acceptInvitation } from '@/app/api/v1/invitations/accept/route';
import { POST as setGstReg } from '@/app/api/v1/corporations/[corporationId]/gst-registrations/route';
import { POST as createClient } from '@/app/api/v1/corporations/[corporationId]/clients/route';
import { POST as createInvoice } from '@/app/api/v1/corporations/[corporationId]/invoices/route';
import { POST as issueInvoice } from '@/app/api/v1/corporations/[corporationId]/invoices/[invoiceId]/issue/route';
import { GET as getAccounts } from '@/app/api/v1/corporations/[corporationId]/accounts/route';
import { GET as getReport } from '@/app/api/v1/corporations/[corporationId]/reports/[report]/route';

let alice: TestUser, bob: TestUser, viewer: TestUser, accountant: TestUser;
let corpA: string, corpB: string;
const today = new Date().toISOString().slice(0, 10);
const year = today.slice(0, 4);
const WINDOW = `?from=${year}-01-01&to=${year}-12-31`;
const report = (u: TestUser, name: string, corp: string, query = WINDOW) =>
  call(getReport, 'GET', '/x', {
    token: u.token,
    params: { corporationId: corp, report: name },
    query,
  });

beforeAll(async () => {
  [alice, bob, viewer, accountant] = (await Promise.all(
    ['alice', 'bob', 'viewer', 'accountant'].map(createUser),
  )) as [TestUser, TestUser, TestUser, TestUser];
  const ws = async (u: TestUser, name: string) =>
    (await call(createWorkspace, 'POST', '/workspaces', { token: u.token, body: { name } })).json
      .id as string;
  const corp = async (u: TestUser, w: string, name: string) => {
    const c = await call(createCorporation, 'POST', '/x', {
      token: u.token,
      params: { workspaceId: w },
      body: { legalName: `${name} Corp`, fiscalYearEndMonth: 12, fiscalYearEndDay: 31 },
    });
    expect(c.status).toBe(201);
    return c.json.id as string;
  };
  const wsA = await ws(alice, 'Phase6 A');
  corpA = await corp(alice, wsA, 'Phase6 A');
  corpB = await corp(bob, await ws(bob, 'Phase6 B'), 'Phase6 B');
  for (const [u, role] of [
    [viewer, 'viewer'],
    [accountant, 'accountant'],
  ] as const) {
    const inv = await call(invite, 'POST', '/x', {
      token: alice.token,
      params: { workspaceId: wsA },
      body: { email: u.email, role },
    });
    expect(inv.status).toBe(201);
    expect(
      (
        await call(acceptInvitation, 'POST', '/x', {
          token: u.token,
          body: { token: inv.json.token },
        })
      ).status,
    ).toBe(200);
  }
  expect(
    (
      await call(setGstReg, 'POST', '/x', {
        token: alice.token,
        params: { corporationId: corpA },
        body: {
          registered: true,
          gstHstNumber: '123456789RT0001',
          filingFrequency: 'quarterly',
          effectiveFrom: '2020-01-01',
        },
      })
    ).status,
  ).toBe(201);
  const client = await call(createClient, 'POST', '/x', {
    token: alice.token,
    params: { corporationId: corpA },
    body: { name: 'Acme Ltd', provinceForTax: 'ON' },
  });
  expect(client.status).toBe(201);
  const inv = await call(createInvoice, 'POST', '/x', {
    token: alice.token,
    params: { corporationId: corpA },
    body: {
      clientId: client.json.id,
      issueDate: today,
      lines: [
        { description: 'Consulting', quantity: '1', unitPrice: '1000.00', taxCode: 'gst_hst' },
      ],
    },
  });
  expect(inv.status, JSON.stringify(inv.json)).toBe(201);
  expect(
    (
      await call(issueInvoice, 'POST', '/x', {
        token: alice.token,
        params: { corporationId: corpA, invoiceId: inv.json.id },
        body: {},
      })
    ).status,
  ).toBe(200);
}, 240_000);

describe('reports read one ledger and agree', () => {
  it('the trial balance and balance sheet balance, and revenue is the invoice before tax', async () => {
    const tb = await report(alice, 'trial-balance', corpA);
    expect(tb.status).toBe(200);
    expect(tb.json.balanced).toBe(true);
    expect(tb.json.totalDebit).toBe(tb.json.totalCredit);
    const bs = await report(alice, 'balance-sheet', corpA);
    expect(bs.json.balanced).toBe(true);
    const pl = await report(alice, 'profit-and-loss', corpA);
    expect(pl.json.revenue.total).toBe('1000.00');
    expect(pl.json.netIncome).toBe('1000.00');
    expect(bs.json.unclosedEarnings).toBe(pl.json.netIncome);
  });
  it('receivables on the balance sheet equal the aging total', async () => {
    const aging = await report(alice, 'ar-aging', corpA);
    expect(aging.status).toBe(200);
    const bs = await report(alice, 'balance-sheet', corpA);
    const ar = (bs.json.assets.lines as { code: string; name: string; amount: string }[]).find(
      (l) => /receivable/i.test(l.name) && !/gst|hst|itc/i.test(l.name),
    );
    expect(ar?.amount).toBe(aging.json.totals.total);
  });
  it('the dashboard equals the reports for the same window', async () => {
    const d = await report(alice, 'dashboard', corpA);
    const pl = await report(alice, 'profit-and-loss', corpA);
    expect(d.status).toBe(200);
    expect(d.json.revenue).toBe(pl.json.revenue.total);
    expect(d.json.expenses).toBe(pl.json.expenses.total);
    expect(d.json.netIncome).toBe(pl.json.netIncome);
  });
  it('the general ledger lists the lines behind a figure', async () => {
    const accounts = await call(getAccounts, 'GET', '/x', {
      token: alice.token,
      params: { corporationId: corpA },
    });
    const rev = (accounts.json.items as { id: string; code: string }[]).find((a) =>
      a.code.startsWith('4'),
    );
    expect(rev).toBeDefined();
    const gl = await report(alice, 'general-ledger', corpA, `${WINDOW}&accountId=${rev!.id}`);
    expect(gl.status).toBe(200);
    expect(gl.json.lineCount).toBeGreaterThanOrEqual(1);
    expect(gl.json.lines[0].sourceType).toBe('invoice');
    expect((await report(alice, 'general-ledger', corpA)).status).toBe(400); // needs an account
  });
});

describe('roles, tenants and validation', () => {
  it('a Viewer cannot read the full reports, an Accountant can', async () => {
    expect((await report(viewer, 'trial-balance', corpA)).status).toBe(403);
    expect((await report(accountant, 'trial-balance', corpA)).status).toBe(200);
  });
  it('another workspace sees nothing', async () => {
    expect((await report(bob, 'trial-balance', corpA)).status).toBe(404);
    const own = await report(bob, 'trial-balance', corpB);
    expect(own.status).toBe(200);
    expect(own.json.lines).toEqual([]);
  });
  it('bad windows and unknown reports are refused', async () => {
    expect(
      (await report(alice, 'trial-balance', corpA, `?from=${year}-12-31&to=${year}-01-01`)).status,
    ).toBe(400);
    expect(
      (await report(alice, 'trial-balance', corpA, '?from=2010-01-01&to=2026-01-01')).status,
    ).toBe(400);
    expect((await report(alice, 'trial-balance', corpA, '?from=nope&to=nope')).status).toBe(400);
    expect((await report(alice, 'no-such-report', corpA)).status).toBe(404);
  });
});

describe('CSV exports are permission-checked and audited', () => {
  it('returns the same totals as the screen, with the header block', async () => {
    const tb = await report(alice, 'trial-balance', corpA);
    const csv = await report(alice, 'trial-balance', corpA, `${WINDOW}&format=csv`);
    expect(csv.status).toBe(200);
    expect(csv.headers.get('content-type')).toMatch(/text\/csv/);
    expect(csv.headers.get('content-disposition')).toMatch(/attachment/);
    const text = csv.json as unknown as string;
    expect(text).toContain('Basis,accrual');
    expect(text).toContain('Currency,CAD');
    expect(text).toContain(`,Total,${tb.json.totalDebit},${tb.json.totalCredit}`);
  });
  it('a Viewer cannot export and the dashboard is not a file', async () => {
    expect((await report(viewer, 'trial-balance', corpA, `${WINDOW}&format=csv`)).status).toBe(403);
    expect((await report(alice, 'dashboard', corpA, `${WINDOW}&format=csv`)).status).toBe(400);
  });
  it('every export left an audit record', async () => {
    const c = new pg.Client({ connectionString: process.env.NL_DB_URL });
    await c.connect();
    try {
      const r = await c.query(
        `select count(*)::int as n from audit.audit_logs where action = 'report.exported' and corporation_id = $1 and entity_id = 'trial-balance'`,
        [corpA],
      );
      expect(r.rows[0].n).toBeGreaterThanOrEqual(1);
    } finally {
      await c.end();
    }
  });
});
