// @vitest-environment node
// Phase 5 API against the real local stack, through the real route handlers: payroll recordkeeping, dividends, GST/HST worksheet,
// filing and payments, period locks, the year-end checklist and the advisories; roles, validation and tenants for every resource.
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { call, createUser, type CallOptions, type TestUser } from '@/test/api-harness';
import type { RouteHandler } from '@/server/api/guards';
import { POST as createWorkspace } from '@/app/api/v1/workspaces/route';
import { POST as createCorporation } from '@/app/api/v1/workspaces/[workspaceId]/corporations/route';
import { POST as invite } from '@/app/api/v1/workspaces/[workspaceId]/invitations/route';
import { POST as acceptInvitation } from '@/app/api/v1/invitations/accept/route';
import { POST as createClient } from '@/app/api/v1/corporations/[corporationId]/clients/route';
import { POST as createBank } from '@/app/api/v1/corporations/[corporationId]/bank-accounts/route';
import { POST as createShareholder } from '@/app/api/v1/corporations/[corporationId]/shareholders/route';
import { POST as setGstReg } from '@/app/api/v1/corporations/[corporationId]/gst-registrations/route';
import { POST as setGstMethod } from '@/app/api/v1/corporations/[corporationId]/gst-methods/route';
import { POST as createInvoice } from '@/app/api/v1/corporations/[corporationId]/invoices/route';
import { POST as issueInvoice } from '@/app/api/v1/corporations/[corporationId]/invoices/[invoiceId]/issue/route';
import {
  GET as listEmployees,
  POST as createEmployee,
} from '@/app/api/v1/corporations/[corporationId]/employees/route';
import {
  GET as getEmployee,
  PUT as putEmployee,
} from '@/app/api/v1/corporations/[corporationId]/employees/[employeeId]/route';
import { POST as saveProfile } from '@/app/api/v1/corporations/[corporationId]/employees/[employeeId]/profile/route';
import { POST as eiReview } from '@/app/api/v1/corporations/[corporationId]/employees/[employeeId]/ei-review/route';
import {
  GET as listRuns,
  POST as createRun,
} from '@/app/api/v1/corporations/[corporationId]/payroll-runs/route';
import {
  GET as getRun,
  PUT as putRun,
  DELETE as deleteRun,
} from '@/app/api/v1/corporations/[corporationId]/payroll-runs/[runId]/route';
import { POST as reviewRun } from '@/app/api/v1/corporations/[corporationId]/payroll-runs/[runId]/review/route';
import { POST as approveRun } from '@/app/api/v1/corporations/[corporationId]/payroll-runs/[runId]/approve/route';
import { POST as payRun } from '@/app/api/v1/corporations/[corporationId]/payroll-runs/[runId]/pay/route';
import { POST as reverseRun } from '@/app/api/v1/corporations/[corporationId]/payroll-runs/[runId]/reverse/route';
import {
  GET as listRemittances,
  POST as createRemittance,
} from '@/app/api/v1/corporations/[corporationId]/payroll-remittances/route';
import { GET as payrollYtd } from '@/app/api/v1/corporations/[corporationId]/payroll-ytd/route';
import { GET as payrollReference } from '@/app/api/v1/corporations/[corporationId]/payroll-reference/route';
import {
  GET as listDividends,
  POST as createDividend,
} from '@/app/api/v1/corporations/[corporationId]/dividends/route';
import {
  GET as getDividend,
  PATCH as patchDividend,
} from '@/app/api/v1/corporations/[corporationId]/dividends/[dividendId]/route';
import { POST as settleDividend } from '@/app/api/v1/corporations/[corporationId]/dividends/[dividendId]/settle/route';
import { POST as cancelDividend } from '@/app/api/v1/corporations/[corporationId]/dividends/[dividendId]/cancel/route';
import { GET as listPeriods } from '@/app/api/v1/corporations/[corporationId]/gst-hst/periods/route';
import { POST as generatePeriods } from '@/app/api/v1/corporations/[corporationId]/gst-hst/periods/generate/route';
import { GET as getPeriod } from '@/app/api/v1/corporations/[corporationId]/gst-hst/periods/[periodId]/route';
import { GET as periodLines } from '@/app/api/v1/corporations/[corporationId]/gst-hst/periods/[periodId]/lines/route';
import { POST as filePeriod } from '@/app/api/v1/corporations/[corporationId]/gst-hst/periods/[periodId]/file/route';
import {
  GET as listGstPayments,
  POST as createGstPayment,
} from '@/app/api/v1/corporations/[corporationId]/gst-hst/payments/route';
import { GET as gstAdvisories } from '@/app/api/v1/corporations/[corporationId]/gst-hst/advisories/route';
import { GET as fiscalPeriods } from '@/app/api/v1/corporations/[corporationId]/fiscal-periods/route';
import { GET as lockHistory } from '@/app/api/v1/corporations/[corporationId]/fiscal-periods/history/route';
import { POST as lockPeriod } from '@/app/api/v1/corporations/[corporationId]/fiscal-periods/[periodId]/lock/route';
import { POST as unlockPeriod } from '@/app/api/v1/corporations/[corporationId]/fiscal-periods/[periodId]/unlock/route';
import { GET as yearEnd } from '@/app/api/v1/corporations/[corporationId]/year-end/[fiscalYearId]/route';
import { GET as advisories } from '@/app/api/v1/corporations/[corporationId]/advisories/route';

let alice: TestUser, bob: TestUser, bookkeeper: TestUser, viewer: TestUser, accountant: TestUser;
let wsA: string, corpA: string, corpQ: string, corpB: string;
const C = (c = corpA) => ({ corporationId: c });
const routeModules = import.meta.glob('../../app/api/v1/**/route.ts', { eager: true }) as Record<
  string,
  Record<string, unknown>
>;
const METHOD_OF = new Map<unknown, string>();
for (const mod of Object.values(routeModules))
  for (const [name, fn] of Object.entries(mod)) METHOD_OF.set(fn, name);
const as = (
  u: TestUser,
  h: RouteHandler,
  params: Record<string, string>,
  extra: Partial<CallOptions> = {},
) => call(h, METHOD_OF.get(h)!, '/', { token: u.token, params, ...extra });
const uuid = () => crypto.randomUUID();

// A fiscal year that started seven months ago: its first two quarters are complete whatever day this runs.
const iso = (d: Date) => d.toISOString().slice(0, 10);
const now = new Date();
const fyEndMonth = ((now.getUTCMonth() + 1 + 4) % 12) + 1;
const fyEndDay = [2].includes(fyEndMonth) ? 28 : [4, 6, 9, 11].includes(fyEndMonth) ? 30 : 31;
const startMonth = (fyEndMonth % 12) + 1;
let startYear = now.getUTCFullYear();
if (new Date(Date.UTC(startYear, startMonth - 1, 1)) > now) startYear -= 1;
const q1 = new Date(Date.UTC(startYear, startMonth - 1, 1));
const plusDays = (d: Date, n: number) => iso(new Date(d.getTime() + n * 86400000));
const addMonths = (d: Date, n: number) =>
  new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1));
const q2 = addMonths(q1, 3);
const q3 = addMonths(q1, 6);
const payDate = plusDays(q3, 1);

async function setup() {
  [alice, bob, bookkeeper, viewer, accountant] = (await Promise.all(
    ['alice', 'bob', 'bookkeeper', 'viewer', 'accountant'].map(createUser),
  )) as [TestUser, TestUser, TestUser, TestUser, TestUser];
  const ws = async (u: TestUser, name: string) =>
    (await call(createWorkspace, 'POST', '/workspaces', { token: u.token, body: { name } })).json
      .id as string;
  const corp = async (u: TestUser, w: string, name: string) => {
    const c = await call(createCorporation, 'POST', '/x', {
      token: u.token,
      params: { workspaceId: w },
      body: {
        legalName: `${name} Corp`,
        fiscalYearEndMonth: fyEndMonth,
        fiscalYearEndDay: fyEndDay,
      },
    });
    expect(c.status).toBe(201);
    return c.json.id as string;
  };
  wsA = await ws(alice, 'Phase5 A');
  corpA = await corp(alice, wsA, 'Phase5 A');
  corpQ = await corp(alice, wsA, 'Phase5 Quick');
  const wsB = await ws(bob, 'Phase5 B');
  corpB = await corp(bob, wsB, 'Phase5 B');
  for (const [u, role] of [
    [bookkeeper, 'bookkeeper'],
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
}
beforeAll(setup, 240_000);
afterAll(() => setQuickFlag(false)); // leave the shared database in its default state

async function setQuickFlag(on: boolean) {
  const c = new pg.Client({ connectionString: process.env.NL_DB_URL });
  await c.connect();
  try {
    await c.query(
      `update ref.feature_flags set enabled = $1, cpa_validated_on = case when $1 then current_date end where key = 'quick_method_estimate'`,
      [on],
    );
  } finally {
    await c.end();
  }
}

let bankId: string,
  holderId: string,
  holder2Id: string,
  empId: string,
  emp2Id: string,
  runId: string,
  dividendId: string;

const item = (employeeId: string, over: Record<string, string> = {}) => ({
  employeeId,
  grossWages: '5000.00',
  federalTax: '700.00',
  provincialTax: '300.00',
  cpp: '280.00',
  cpp2: '0.00',
  ei: '81.50',
  otherDeductions: '10.00',
  netPay: '3628.50',
  employerCpp: '280.00',
  employerEi: '114.10',
  employerBenefits: '50.00',
  ...over,
});

describe('payroll recordkeeping', () => {
  it('Owner sets up a bank account, shareholders and employees; roles are enforced', async () => {
    bankId = (
      await as(alice, createBank, C(), { body: { name: 'Chequing', accountType: 'chequing' } })
    ).json.id;
    holderId = (await as(alice, createShareholder, C(), { body: { name: 'Owner One' } })).json.id;
    holder2Id = (await as(alice, createShareholder, C(), { body: { name: 'Owner Two' } })).json.id;
    const body = { fullName: 'Owner One', provinceOfEmployment: 'ON', shareholderId: holderId };
    expect((await as(bookkeeper, createEmployee, C(), { body })).status).toBe(403);
    expect((await as(viewer, createEmployee, C(), { body })).status).toBe(403);
    expect((await as(accountant, createEmployee, C(), { body })).status).toBe(403);
    const created = await as(alice, createEmployee, C(), { body });
    expect(created.status).toBe(201);
    empId = created.json.id;
    emp2Id = (
      await as(alice, createEmployee, C(), {
        body: { fullName: 'Ann Worker', provinceOfEmployment: 'ON' },
      })
    ).json.id;
    expect(
      (
        await as(alice, createEmployee, C(), {
          body: { fullName: 'Hack', provinceOfEmployment: 'ON', sin: '123456789' },
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await as(alice, createEmployee, C(), {
          body: { fullName: 'Hack', provinceOfEmployment: 'ZZ' },
        })
      ).status,
    ).toBe(400);
    expect((await as(viewer, listEmployees, C())).status).toBe(403);
    expect((await as(bookkeeper, listEmployees, C())).json.items).toHaveLength(2);
    expect(
      (
        await as(
          alice,
          putEmployee,
          { ...C(), employeeId: empId },
          { body: { ...body, roleTitle: 'President' } },
        )
      ).status,
    ).toBe(200);
    expect((await as(alice, getEmployee, { ...C(), employeeId: empId })).json.roleTitle).toBe(
      'President',
    );
  });

  it('EI eligibility starts unreviewed and only changes with a reason; the Accountant reviews', async () => {
    const p = { employeeId: empId };
    const profile = {
      effectiveFrom: plusDays(q1, 0),
      annualSalary: '60000.00',
      ownershipPercentage: '60',
    };
    expect(
      (
        await as(
          alice,
          saveProfile,
          { ...C(), ...p },
          { body: { ...profile, eiEligibilityStatus: 'not_insurable' } },
        )
      ).status,
    ).toBe(400);
    expect((await as(alice, saveProfile, { ...C(), ...p }, { body: profile })).status).toBe(201);
    const e = await as(alice, getEmployee, { ...C(), ...p });
    expect(e.json.profiles[0].eiEligibilityStatus).toBe('unreviewed');
    expect(
      (
        await as(
          bookkeeper,
          eiReview,
          { ...C(), ...p },
          { body: { status: 'not_insurable', reason: 'Controls more than 40%' } },
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await as(
          accountant,
          eiReview,
          { ...C(), ...p },
          { body: { status: 'not_insurable', reason: 'Controls more than 40%' } },
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await as(
          accountant,
          eiReview,
          { ...C(), ...p },
          { body: { status: 'insurable', reason: 'x' } },
        )
      ).status,
    ).toBe(400);
    expect(
      (await as(alice, getEmployee, { ...C(), ...p })).json.profiles[0].eiEligibilityStatus,
    ).toBe('not_insurable');
  });

  it('a run is entered, warned about, reviewed, approved, paid and appears in year-to-date', async () => {
    const mk = (items: unknown[]) => ({
      payPeriodStart: plusDays(q1, 0),
      payPeriodEnd: plusDays(q1, 26),
      paymentDate: plusDays(q1, 28),
      items,
    });
    expect((await as(bookkeeper, createRun, C(), { body: mk([item(empId)]) })).status).toBe(403);
    expect((await as(alice, createRun, C(), { body: mk([]) })).status).toBe(400);
    expect((await as(alice, createRun, C(), { body: mk([item(empId), item(empId)]) })).status).toBe(
      409,
    );
    const bad = await as(alice, createRun, C(), { body: mk([item(empId, { netPay: '3000.00' })]) });
    expect(bad.status).toBe(201);
    const badDetail = await as(alice, getRun, { ...C(), runId: bad.json.id });
    expect(badDetail.json.items[0].warnings.map((w: { code: string }) => w.code)).toContain(
      'net_mismatch',
    );
    expect((await as(alice, approveRun, { ...C(), runId: bad.json.id }, { body: {} })).status).toBe(
      400,
    );
    expect((await as(alice, deleteRun, { ...C(), runId: bad.json.id })).status).toBe(200);

    const run = await as(alice, createRun, C(), {
      body: { ...mk([item(empId)]), clientRequestId: uuid() },
    });
    expect(run.status).toBe(201);
    runId = run.json.id;
    const detail = await as(accountant, getRun, { ...C(), runId });
    expect(detail.status).toBe(200);
    expect(detail.json.totals.craSourceDeductions).toBe('1361.50');
    expect(detail.json.totals.totalPayrollCost).toBe('5444.10');
    expect(detail.json.items[0].eiStatus).toBe('not_insurable');
    expect(detail.json.items[0].warnings.map((w: { code: string }) => w.code)).toContain(
      'ei_not_insurable',
    );
    expect((await as(bookkeeper, reviewRun, { ...C(), runId })).status).toBe(403);
    expect((await as(accountant, reviewRun, { ...C(), runId })).status).toBe(200);
    expect((await as(viewer, approveRun, { ...C(), runId }, { body: {} })).status).toBe(403);
    expect((await as(alice, approveRun, { ...C(), runId }, { body: {} })).status).toBe(200);
    const again = await as(alice, approveRun, { ...C(), runId }, { body: {} });
    expect(again.status).toBe(200);
    expect((await as(alice, putRun, { ...C(), runId }, { body: mk([item(empId)]) })).status).toBe(
      403,
    );
    expect(
      (
        await as(
          alice,
          payRun,
          { ...C(), runId },
          { body: { paidOn: plusDays(q1, 20), method: 'bank_account', bankAccountId: bankId } },
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await as(
          alice,
          payRun,
          { ...C(), runId },
          { body: { paidOn: plusDays(q1, 28), method: 'bank_account', bankAccountId: bankId } },
        )
      ).status,
    ).toBe(200);
    const ytd = await as(alice, payrollYtd, C());
    expect(
      ytd.json.items.find((r: { fullName: string }) => r.fullName === 'Owner One').grossWages,
    ).toBe('5000.00');
    expect((await as(viewer, payrollYtd, C())).status).toBe(403);
  });

  it('a run paid by crediting the shareholder loan needs every employee to be a shareholder', async () => {
    const mk = (employeeId: string) => ({
      payPeriodStart: plusDays(q1, 30),
      payPeriodEnd: plusDays(q1, 56),
      paymentDate: plusDays(q1, 58),
      items: [
        item(employeeId, {
          grossWages: '1000.00',
          federalTax: '100.00',
          provincialTax: '0.00',
          cpp: '0.00',
          ei: '0.00',
          otherDeductions: '0.00',
          netPay: '900.00',
          employerCpp: '0.00',
          employerEi: '0.00',
          employerBenefits: '0.00',
        }),
      ],
    });
    const a = (await as(alice, createRun, C(), { body: mk(emp2Id) })).json.id;
    expect((await as(alice, approveRun, { ...C(), runId: a }, { body: {} })).status).toBe(200);
    expect(
      (
        await as(
          alice,
          payRun,
          { ...C(), runId: a },
          { body: { paidOn: plusDays(q1, 60), method: 'shareholder_loan' } },
        )
      ).status,
    ).toBe(400);
    const b = (await as(alice, createRun, C(), { body: mk(empId) })).json.id;
    expect((await as(alice, approveRun, { ...C(), runId: b }, { body: {} })).status).toBe(200);
    expect(
      (
        await as(
          alice,
          payRun,
          { ...C(), runId: b },
          { body: { paidOn: plusDays(q1, 60), method: 'shareholder_loan' } },
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await as(
          alice,
          reverseRun,
          { ...C(), runId: a },
          { body: { reverseDate: plusDays(q1, 61), reason: 'x' } },
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await as(
          alice,
          reverseRun,
          { ...C(), runId: a },
          { body: { reverseDate: plusDays(q1, 61), reason: 'Entered by mistake' } },
        )
      ).status,
    ).toBe(200);
    expect(
      (await as(alice, listRuns, C(), {})).json.items.find((r: { id: string }) => r.id === a)
        .status,
    ).toBe('reversed');
  });

  it('remittances: what is owed per window, a recorded payment, and no more than is owed', async () => {
    const r = await as(accountant, listRemittances, C());
    expect(r.status).toBe(200);
    expect(r.json.windows.length).toBeGreaterThan(0);
    expect(r.json.estimateNotice).toMatch(/no CPA has validated/);
    const w = r.json.windows[r.json.windows.length - 1];
    expect(w.confirmDueDate).toBe(true);
    const body = {
      windowStart: w.windowStart,
      windowEnd: w.windowEnd,
      paymentDate: payDate,
      bankAccountId: bankId,
      deductionsAmount: w.owedDeductions,
      employerAmount: w.owedEmployer,
      clientRequestId: uuid(),
    };
    expect((await as(bookkeeper, createRemittance, C(), { body })).status).toBe(403);
    expect(
      (
        await as(alice, createRemittance, C(), {
          body: { ...body, deductionsAmount: '99999.00', clientRequestId: uuid() },
        })
      ).status,
    ).toBe(400);
    expect((await as(alice, createRemittance, C(), { body })).status).toBe(201);
    const after = (await as(alice, listRemittances, C())).json.windows.find(
      (x: { windowStart: string }) => x.windowStart === w.windowStart,
    );
    expect(after.outstandingDeductions).toBe('0.00');
    expect((await as(alice, payrollReference, C())).json.calculatorUrl).toMatch(
      /payroll-deductions-online-calculator/,
    );
  });
});

describe('dividends are separate from payroll', () => {
  it('declare, settle, records and cancel, with roles', async () => {
    const body = {
      shareholderId: holderId,
      declarationDate: plusDays(q1, 5),
      paymentDate: plusDays(q1, 6),
      dividendType: 'non_eligible',
      grossAmount: '1000.00',
      clientRequestId: uuid(),
    };
    expect((await as(bookkeeper, createDividend, C(), { body })).status).toBe(403);
    expect((await as(accountant, createDividend, C(), { body })).status).toBe(403);
    expect(
      (
        await as(alice, createDividend, C(), {
          body: { ...body, paymentDate: plusDays(q1, 1), clientRequestId: uuid() },
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await as(alice, createDividend, C(), {
          body: { ...body, grossAmount: '0.00', clientRequestId: uuid() },
        })
      ).status,
    ).toBe(400);
    const d = await as(alice, createDividend, C(), { body });
    expect(d.status).toBe(201);
    dividendId = d.json.id;
    expect((await as(viewer, listDividends, C())).status).toBe(403);
    const list = await as(alice, listDividends, C());
    expect(list.json.items[0].shareholderName).toBeTruthy();
    expect(
      (
        await as(
          alice,
          settleDividend,
          { ...C(), dividendId },
          { body: { paidOn: plusDays(q1, 6), method: 'bank_account' } },
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await as(
          alice,
          settleDividend,
          { ...C(), dividendId },
          { body: { paidOn: plusDays(q1, 6), method: 'bank_account', bankAccountId: bankId } },
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await as(
          alice,
          patchDividend,
          { ...C(), dividendId },
          { body: { t5Status: 'in_preparation' } },
        )
      ).status,
    ).toBe(200);
    expect(
      (await as(alice, patchDividend, { ...C(), dividendId }, { body: { grossAmount: '1.00' } }))
        .status,
    ).toBe(400);
    const got = await as(alice, getDividend, { ...C(), dividendId });
    expect(got.json.status).toBe('paid');
    expect(got.json.t5Status).toBe('in_preparation');
    const d2 = (
      await as(alice, createDividend, C(), {
        body: { ...body, shareholderId: holder2Id, grossAmount: '250.00', clientRequestId: uuid() },
      })
    ).json.id;
    expect(
      (
        await as(
          alice,
          settleDividend,
          { ...C(), dividendId: d2 },
          { body: { paidOn: plusDays(q1, 6), method: 'shareholder_loan' } },
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await as(
          alice,
          cancelDividend,
          { ...C(), dividendId: d2 },
          { body: { cancelDate: plusDays(q1, 7), reason: 'Declared in error' } },
        )
      ).status,
    ).toBe(200);
    expect((await as(alice, getDividend, { ...C(), dividendId: d2 })).json.status).toBe(
      'cancelled',
    );
  });
});

describe('GST/HST: worksheet, filing, payments', () => {
  let clientId: string, periodQ1: string;
  const invoice = async (c: string, cl: string, date: string, price: string) => {
    const r = await as(alice, createInvoice, C(c), {
      body: {
        clientId: cl,
        issueDate: date,
        lines: [{ description: 'Consulting', quantity: '1', unitPrice: price, taxCode: 'gst_hst' }],
      },
    });
    expect(r.status).toBe(201);
    expect(
      (await as(alice, issueInvoice, { ...C(c), invoiceId: r.json.id }, { body: {} })).status,
    ).toBe(200);
  };
  it('registration, invoices, and a worksheet that is labelled an estimate', async () => {
    const reg = {
      registered: true,
      gstHstNumber: '123456789RT0001',
      filingFrequency: 'quarterly',
      effectiveFrom: '2020-01-01',
    };
    expect((await as(alice, setGstReg, C(), { body: reg })).status).toBe(201);
    clientId = (
      await as(alice, createClient, C(), { body: { name: 'Acme Ltd', provinceForTax: 'ON' } })
    ).json.id;
    await invoice(corpA, clientId, plusDays(q1, 10), '1000.00');
    await invoice(corpA, clientId, plusDays(q2, 10), '500.00');
    const list = await as(viewer, listPeriods, C());
    expect(list.status).toBe(200);
    expect(list.json.notice).toMatch(/Weekends and holidays/);
    const items = list.json.items as { id: string; periodStart: string; status: string }[];
    periodQ1 = items.find((p) => p.periodStart === iso(q1))!.id;
    const ws = await as(viewer, getPeriod, { ...C(), periodId: periodQ1 });
    expect(ws.status).toBe(200);
    expect(ws.json.worksheet.taxCollected).toBe('130.00');
    expect(ws.json.worksheet.salesTotal).toBe('1000.00');
    expect(ws.json.worksheet.estimatedNetTax).toBe('130.00');
    const e = ws.json.worksheet.estimate;
    expect(e.isEstimate).toBe(true);
    expect(e.cpaValidated).toBe(false);
    expect(e.taxYear).toBe(q1.getUTCFullYear());
    expect(e.calculatedAt).toMatch(/^\d{4}-/);
    expect(e.statement).toMatch(/estimate/i);
    expect(e.jurisdiction).toMatch(/ON/);
    expect(e.assumptions.join(' ')).toMatch(/No CPA has validated/);
    const lines = await as(
      viewer,
      periodLines,
      { ...C(), periodId: periodQ1 },
      { query: '?kind=collected' },
    );
    expect(lines.status).toBe(200);
    expect(lines.json.items.length).toBe(1);
    expect(lines.json.items[0].sourceType).toBe('invoice');
  });

  it('a period is recorded as filed by Owner, Admin or Accountant only, and filing locks it', async () => {
    const body = {
      filedOn: plusDays(q2, 1),
      reviewed: { taxCollected: '130.00', itcClaimed: '0.00' },
      clientRequestId: uuid(),
    };
    expect(
      (await as(bookkeeper, filePeriod, { ...C(), periodId: periodQ1 }, { body })).status,
    ).toBe(403);
    expect((await as(viewer, filePeriod, { ...C(), periodId: periodQ1 }, { body })).status).toBe(
      403,
    );
    expect(
      (
        await as(
          accountant,
          filePeriod,
          { ...C(), periodId: periodQ1 },
          { body: { ...body, reviewed: { taxCollected: '1.00', itcClaimed: '0.00' } } },
        )
      ).status,
    ).toBe(409);
    expect(
      (
        await as(
          accountant,
          filePeriod,
          { ...C(), periodId: periodQ1 },
          { body: { ...body, quickRemittance: '10.00', clientRequestId: uuid() } },
        )
      ).status,
    ).toBe(400);
    expect(
      (await as(accountant, filePeriod, { ...C(), periodId: periodQ1 }, { body })).status,
    ).toBe(200);
    expect(
      (await as(accountant, filePeriod, { ...C(), periodId: periodQ1 }, { body })).status,
    ).toBe(200); // replay
    expect(
      (
        await as(
          accountant,
          filePeriod,
          { ...C(), periodId: periodQ1 },
          { body: { ...body, clientRequestId: uuid() } },
        )
      ).status,
    ).toBe(409);
    const p = await as(viewer, getPeriod, { ...C(), periodId: periodQ1 });
    expect(p.json.period.status).toBe('filed');
    expect(p.json.period.netTax).toBe('130.00');
    expect(p.json.period.paymentStatus).toBe('owing');
    expect(p.json.source).toBe('snapshot');
    expect(p.json.liveDiffers).toBe(false);
    expect(p.json.worksheet.estimate.cpaValidated).toBe(false);
    const late = await as(alice, createInvoice, C(), {
      body: {
        clientId,
        issueDate: plusDays(q1, 12),
        lines: [{ description: 'Late', quantity: '1', unitPrice: '10.00', taxCode: 'gst_hst' }],
      },
    });
    expect(late.status).toBe(409); // not even a draft can be dated into a month the filing locked
  });

  it('payments against the return, with roles and a warning (not a refusal) for more than the recorded net tax', async () => {
    const body = {
      periodId: periodQ1,
      kind: 'remittance',
      paymentDate: payDate,
      bankAccountId: bankId,
      amount: '100.00',
      clientRequestId: uuid(),
    };
    expect((await as(bookkeeper, createGstPayment, C(), { body })).status).toBe(403);
    expect((await as(accountant, createGstPayment, C(), { body })).status).toBe(201);
    expect(
      (
        await as(accountant, createGstPayment, C(), {
          body: { ...body, amount: '30.00', clientRequestId: uuid() },
        })
      ).status,
    ).toBe(201);
    expect(
      (await as(viewer, getPeriod, { ...C(), periodId: periodQ1 })).json.period.paymentStatus,
    ).toBe('paid');
    const over = await as(alice, createGstPayment, C(), {
      body: { ...body, amount: '5.00', clientRequestId: uuid() },
    });
    expect(over.status).toBe(201); // more than the net tax recorded is allowed ...
    expect(over.json.warning).toMatch(/more than/); // ... with a warning
    const pb = await as(alice, createGstPayment, C(), {
      body: {
        kind: 'prior_balance',
        paymentDate: payDate,
        bankAccountId: bankId,
        amount: '1.00',
        clientRequestId: uuid(),
      },
    });
    expect(pb.status).toBe(201);
    expect((await as(viewer, listGstPayments, C())).json.items).toHaveLength(4);
  });

  it('periods can be generated by those who prepare, not by a Viewer', async () => {
    expect((await as(viewer, generatePeriods, C(), { body: {} })).status).toBe(403);
    expect((await as(bookkeeper, generatePeriods, C(), { body: {} })).status).toBe(200);
  });

  it('Quick Method: an estimate from the versioned rules, and the posted remittance is the one the person enters', async () => {
    expect(
      (
        await as(alice, setGstReg, C(corpQ), {
          body: {
            registered: true,
            gstHstNumber: '123456789RT0001',
            filingFrequency: 'quarterly',
            effectiveFrom: '2020-01-01',
          },
        })
      ).status,
    ).toBe(201);
    expect(
      (
        await as(alice, setGstMethod, C(corpQ), {
          body: { method: 'quick', effectiveFrom: iso(q1) },
        })
      ).status,
    ).toBe(201);
    const cl = (
      await as(alice, createClient, C(corpQ), {
        body: { name: 'Quick Client', provinceForTax: 'ON' },
      })
    ).json.id;
    await invoice(corpQ, cl, plusDays(q1, 10), '1000.00');
    const periods = (await as(alice, listPeriods, C(corpQ))).json.items as {
      id: string;
      periodStart: string;
    }[];
    const pq = periods.find((p) => p.periodStart === iso(q1))!.id;
    const ws = (await as(alice, getPeriod, { ...C(corpQ), periodId: pq })).json;
    expect(ws.method).toBe('quick');
    // recordkeeping-only by default (D-115): nothing is estimated until the flag is switched on after a CPA signs
    expect(ws.quickEstimateEnabled).toBe(false);
    expect(ws.worksheet.quick).toBeNull();
    await setQuickFlag(true);
    const on = (await as(alice, getPeriod, { ...C(corpQ), periodId: pq })).json;
    expect(on.quickEstimateEnabled).toBe(true);
    Object.assign(ws, on);
    expect(ws.worksheet.quick.available).toBe(true);
    expect(ws.worksheet.quick.taxIncludedTotal).toBe('1130.00');
    expect(ws.worksheet.quick.grossRemittance).toBe('99.44'); // 8.8% of 1,130.00 (Ontario column, HST 13%)
    expect(ws.worksheet.quick.credit).toBe('11.30'); // 1% of the first $30,000
    expect(ws.worksheet.quick.estimatedRemittance).toBe('88.14'); // 99.44 less the 1% credit
    expect(ws.worksheet.estimate.assumptions.join(' ')).toMatch(/Quick Method/);
    expect(
      ws.worksheet.estimate.ruleVersions.some((r: { rule: string }) =>
        r.rule.startsWith('quick_method_rate'),
      ),
    ).toBe(true);
    const base = {
      filedOn: plusDays(q2, 1),
      reviewed: { taxCollected: '130.00', itcClaimed: '0.00' },
    };
    expect(
      (
        await as(
          alice,
          filePeriod,
          { ...C(corpQ), periodId: pq },
          { body: { ...base, clientRequestId: uuid() } },
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await as(
          alice,
          filePeriod,
          { ...C(corpQ), periodId: pq },
          { body: { ...base, quickRemittance: '130.01', clientRequestId: uuid() } },
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await as(
          alice,
          filePeriod,
          { ...C(corpQ), periodId: pq },
          { body: { ...base, quickRemittance: '990.00', clientRequestId: uuid() } },
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await as(
          alice,
          filePeriod,
          { ...C(corpQ), periodId: pq },
          { body: { ...base, quickRemittance: '88.00', clientRequestId: uuid() } },
        )
      ).status,
    ).toBe(200);
    const filed = (await as(alice, getPeriod, { ...C(corpQ), periodId: pq })).json.period;
    expect(filed.quickRemittance).toBe('88.00');
    expect(filed.quickEstimate).toBe('88.14');
    expect(filed.netTax).toBe('88.00');
  });

  it('the advisories are advisories', async () => {
    const a = await as(viewer, gstAdvisories, C());
    expect(a.status).toBe(200);
    expect(a.json.smallSupplier.estimate.cpaValidated).toBe(false);
    expect(a.json.smallSupplier.message).toMatch(/registered/);
    expect(a.json.quickMethodLimit).toBeNull(); // a regular-method corporation is not told about the Quick Method limit
    const q = await as(viewer, gstAdvisories, C(corpQ));
    expect(q.json.quickMethodLimit.message).toMatch(/Quick Method limit/);
  });
});

describe('period locks, the year-end checklist and advisories', () => {
  let monthId: string, yearId: string;
  it('Viewer can see the periods; Bookkeeper cannot lock; Owner locks; unlock needs a reason; history is kept', async () => {
    const l = await as(viewer, fiscalPeriods, C());
    expect(l.status).toBe(200);
    const open = (
      l.json.items as { id: string; status: string; periodStart: string; fiscalYearId: string }[]
    )
      .filter((p) => p.status === 'open' && p.periodStart >= iso(q3))
      .sort((a, b) => (a.periodStart < b.periodStart ? -1 : 1))[0]!;
    monthId = open.id;
    yearId = open.fiscalYearId;
    expect(
      (await as(bookkeeper, lockPeriod, { ...C(), periodId: monthId }, { body: {} })).status,
    ).toBe(403);
    expect((await as(viewer, lockPeriod, { ...C(), periodId: monthId }, { body: {} })).status).toBe(
      403,
    );
    expect(
      (
        await as(
          alice,
          lockPeriod,
          { ...C(), periodId: monthId },
          { body: { reason: 'Month reviewed' } },
        )
      ).status,
    ).toBe(200);
    expect((await as(alice, lockPeriod, { ...C(), periodId: monthId }, { body: {} })).status).toBe(
      409,
    );
    expect(
      (
        await as(
          bookkeeper,
          unlockPeriod,
          { ...C(), periodId: monthId },
          { body: { reason: 'Need to correct' } },
        )
      ).status,
    ).toBe(403);
    expect(
      (await as(alice, unlockPeriod, { ...C(), periodId: monthId }, { body: { reason: 'no' } }))
        .status,
    ).toBe(400);
    expect(
      (
        await as(
          accountant,
          unlockPeriod,
          { ...C(), periodId: monthId },
          { body: { reason: 'Correct a missed bill' } },
        )
      ).status,
    ).toBe(200);
    expect((await as(alice, lockPeriod, { ...C(), periodId: monthId }, { body: {} })).status).toBe(
      200,
    ); // a relock
    const h = await as(accountant, lockHistory, C());
    expect((h.json.items as { action: string }[]).map((x) => x.action)).toEqual(
      expect.arrayContaining(['lock', 'unlock', 'relock']),
    );
    expect((await as(viewer, lockHistory, C())).status).toBe(403);
  });

  it('the year-end checklist counts what needs attention and says plainly what it cannot know', async () => {
    const r = await as(accountant, yearEnd, { ...C(), fiscalYearId: yearId });
    expect(r.status).toBe(200);
    const byKey = Object.fromEntries(
      (r.json.items as { key: string; status: string }[]).map((i) => [i.key, i]),
    );
    expect(byKey.bank_reconciliation?.status).toBe('not_available');
    expect(byKey.foreign_currency?.status).toBe('not_available');
    expect(byKey.prepaid_expenses?.status).toBe('manual');
    expect(byKey.dividend_resolutions?.status).toBe('attention'); // the dividends above have no resolution document
    expect(r.json.notice).toMatch(/changes nothing/);
    expect((await as(viewer, yearEnd, { ...C(), fiscalYearId: yearId })).status).toBe(403);
    expect((await as(alice, yearEnd, { ...C(), fiscalYearId: uuid() })).status).toBe(404);
  });

  it('the personal services business advisory is worded as a discussion, from simple facts', async () => {
    const a = await as(viewer, advisories, C());
    expect(a.status).toBe(200);
    expect(
      (
        await as(
          alice,
          putEmployee,
          { ...C(), employeeId: emp2Id },
          { body: { fullName: 'Ann Worker', provinceOfEmployment: 'ON', status: 'archived' } },
        )
      ).status,
    ).toBe(200);
    const a2 = await as(viewer, advisories, C());
    const psb = (a2.json.items as { id: string; title: string; body: string }[]).find(
      (x) => x.id === 'personal_services_business',
    );
    expect(psb?.title).toMatch(/discussing with your accountant/);
    expect(psb?.body).toMatch(/not a finding/);
    // a second employee who is not a shareholder removes the fact the advisory rests on
    expect(
      (
        await as(alice, createEmployee, C(), {
          body: { fullName: 'Staff Member', provinceOfEmployment: 'ON' },
        })
      ).status,
    ).toBe(201);
    const b = await as(viewer, advisories, C());
    expect(
      (b.json.items as { id: string }[]).some((x) => x.id === 'personal_services_business'),
    ).toBe(false);
  });
});

describe('attribution under concurrency (real parallel requests)', () => {
  it('late corrections racing the filing of the next period never change what was filed', async () => {
    const ws = wsA;
    const c = await call(createCorporation, 'POST', '/x', {
      token: alice.token,
      params: { workspaceId: ws },
      body: { legalName: 'Race Corp', fiscalYearEndMonth: fyEndMonth, fiscalYearEndDay: fyEndDay },
    });
    expect(c.status).toBe(201);
    const corpR = c.json.id as string;
    expect(
      (
        await as(alice, setGstReg, C(corpR), {
          body: {
            registered: true,
            gstHstNumber: '123456789RT0001',
            filingFrequency: 'quarterly',
            effectiveFrom: '2020-01-01',
          },
        })
      ).status,
    ).toBe(201);
    const cl = (
      await as(alice, createClient, C(corpR), { body: { name: 'Racer', provinceForTax: 'ON' } })
    ).json.id as string;
    const post = async (date: string, price: string) => {
      const r = await as(alice, createInvoice, C(corpR), {
        body: {
          clientId: cl,
          issueDate: date,
          lines: [{ description: 'Work', quantity: '1', unitPrice: price, taxCode: 'gst_hst' }],
        },
      });
      expect(r.status).toBe(201);
      return r.json.id as string;
    };
    const issue = (id: string) =>
      as(alice, issueInvoice, { ...C(corpR), invoiceId: id }, { body: {} });
    expect((await issue(await post(plusDays(q1, 10), '1000.00'))).status).toBe(200);
    expect((await issue(await post(plusDays(q2, 10), '500.00'))).status).toBe(200);
    const periods = async () =>
      (await as(alice, listPeriods, C(corpR))).json.items as {
        id: string;
        periodStart: string;
        status: string;
      }[];
    const p1 = (await periods()).find((p) => p.periodStart === iso(q1))!.id;
    const p2 = (await periods()).find((p) => p.periodStart === iso(q2))!.id;
    expect(
      (
        await as(
          accountant,
          filePeriod,
          { ...C(corpR), periodId: p1 },
          {
            body: {
              filedOn: plusDays(q2, 1),
              reviewed: { taxCollected: '130.00', itcClaimed: '0.00' },
              clientRequestId: uuid(),
            },
          },
        )
      ).status,
    ).toBe(200);
    // unlock the month that holds a date of the filed quarter, and draft several corrections dated there
    const date = plusDays(q1, 12);
    const month = (
      (await as(alice, fiscalPeriods, C(corpR))).json.items as {
        id: string;
        periodStart: string;
        periodEnd: string;
      }[]
    ).find((m) => m.periodStart <= date && m.periodEnd >= date)!;
    expect(
      (
        await as(
          accountant,
          unlockPeriod,
          { ...C(corpR), periodId: month.id },
          { body: { reason: 'Late corrections' } },
        )
      ).status,
    ).toBe(200);
    const drafts = await Promise.all(
      Array.from({ length: 6 }, (_v, i) => post(date, `${10 + i}.00`)),
    );
    // issue them all while the next period is being recorded as filed
    let filed = 0;
    for (let attempt = 0; attempt < 6 && !filed; attempt++) {
      const live = await as(accountant, getPeriod, { ...C(corpR), periodId: p2 });
      const body = {
        filedOn: plusDays(q3, 1),
        reviewed: {
          taxCollected: live.json.worksheet.taxCollected,
          itcClaimed: live.json.worksheet.itcClaimed,
        },
        clientRequestId: uuid(),
      };
      const [fileRes, ...issued] = await Promise.all([
        as(accountant, filePeriod, { ...C(corpR), periodId: p2 }, { body }),
        ...drafts.map((d) => issue(d)),
      ]);
      for (const r of issued) expect([200, 409]).toContain(r.status); // an issue that lost the race to a lock may be refused; none may corrupt a return
      if (fileRes.status === 200) filed = 1;
      else expect([409]).toContain(fileRes.status); // the figures moved under the filing: refused, never wrong
      for (const d of drafts) if (issued.length) await issue(d); // idempotent: bring the rest in
    }
    expect(filed).toBe(1);
    const after = await as(accountant, getPeriod, { ...C(corpR), periodId: p2 });
    expect(after.json.period.status).toBe('filed');
    expect(after.json.source).toBe('snapshot');
    expect(after.json.liveDiffers).toBe(false); // the lines attributed to the filed period still equal its snapshot
    const first = await as(accountant, getPeriod, { ...C(corpR), periodId: p1 });
    expect(first.json.liveDiffers).toBe(false);
    expect(first.json.period.taxCollected).toBe('130.00');
  });
});

describe('replay under concurrency', () => {
  it('the same filing request sent three times at once records one return and answers all three', async () => {
    const c = await call(createCorporation, 'POST', '/x', {
      token: alice.token,
      params: { workspaceId: wsA },
      body: {
        legalName: 'Replay Corp',
        fiscalYearEndMonth: fyEndMonth,
        fiscalYearEndDay: fyEndDay,
      },
    });
    const corpP = c.json.id as string;
    expect(
      (
        await as(alice, setGstReg, C(corpP), {
          body: {
            registered: true,
            gstHstNumber: '123456789RT0001',
            filingFrequency: 'quarterly',
            effectiveFrom: '2020-01-01',
          },
        })
      ).status,
    ).toBe(201);
    const cl = (
      await as(alice, createClient, C(corpP), { body: { name: 'Replayer', provinceForTax: 'ON' } })
    ).json.id as string;
    const inv = await as(alice, createInvoice, C(corpP), {
      body: {
        clientId: cl,
        issueDate: plusDays(q1, 10),
        lines: [{ description: 'Work', quantity: '1', unitPrice: '100.00', taxCode: 'gst_hst' }],
      },
    });
    expect(
      (await as(alice, issueInvoice, { ...C(corpP), invoiceId: inv.json.id }, { body: {} })).status,
    ).toBe(200);
    const pid = (
      (await as(alice, listPeriods, C(corpP))).json.items as { id: string; periodStart: string }[]
    ).find((p) => p.periodStart === iso(q1))!.id;
    const body = {
      filedOn: plusDays(q2, 1),
      reviewed: { taxCollected: '13.00', itcClaimed: '0.00' },
      clientRequestId: uuid(),
    };
    const res = await Promise.all(
      [1, 2, 3].map(() => as(accountant, filePeriod, { ...C(corpP), periodId: pid }, { body })),
    );
    expect(res.map((r) => r.status)).toEqual([200, 200, 200]);
    const after = (await as(accountant, getPeriod, { ...C(corpP), periodId: pid })).json;
    expect(after.period.status).toBe('filed');
    expect(after.period.netTax).toBe('13.00');
  });
});

describe('tenant isolation of every new resource', () => {
  it('another workspace gets 404 on every path, and a foreign id is 404 inside mine', async () => {
    const other = C();
    const checks: [RouteHandler, Record<string, string>, unknown?][] = [
      [listEmployees, other],
      [createEmployee, other, { fullName: 'x', provinceOfEmployment: 'ON' }],
      [getEmployee, { ...other, employeeId: empId }],
      [putEmployee, { ...other, employeeId: empId }, { fullName: 'x', provinceOfEmployment: 'ON' }],
      [saveProfile, { ...other, employeeId: empId }, { effectiveFrom: '2026-01-01' }],
      [eiReview, { ...other, employeeId: empId }, { status: 'insurable', reason: 'because' }],
      [listRuns, other],
      [createRun, other, {}],
      [getRun, { ...other, runId }],
      [reviewRun, { ...other, runId }],
      [approveRun, { ...other, runId }, {}],
      [payRun, { ...other, runId }, {}],
      [reverseRun, { ...other, runId }, {}],
      [listRemittances, other],
      [createRemittance, other, {}],
      [payrollYtd, other],
      [payrollReference, other],
      [listDividends, other],
      [createDividend, other, {}],
      [getDividend, { ...other, dividendId }],
      [settleDividend, { ...other, dividendId }, {}],
      [cancelDividend, { ...other, dividendId }, {}],
      [putRun, { ...other, runId }, {}],
      [deleteRun, { ...other, runId }],
      [patchDividend, { ...other, dividendId }, {}],
      [getPeriod, { ...other, periodId: uuid() }],
      [periodLines, { ...other, periodId: uuid() }],
      [filePeriod, { ...other, periodId: uuid() }, {}],
      [lockPeriod, { ...other, periodId: uuid() }, {}],
      [unlockPeriod, { ...other, periodId: uuid() }, {}],
      [yearEnd, { ...other, fiscalYearId: uuid() }],
      [listPeriods, other],
      [generatePeriods, other, {}],
      [listGstPayments, other],
      [createGstPayment, other, {}],
      [gstAdvisories, other],
      [fiscalPeriods, other],
      [lockHistory, other],
      [advisories, other],
    ];
    for (const [h, params, body] of checks)
      expect((await as(bob, h, params, body ? { body } : {})).status, METHOD_OF.get(h)).toBe(404);
    expect((await as(bob, getRun, { corporationId: corpB, runId })).status).toBe(404);
    expect((await as(alice, getRun, { ...C(), runId: uuid() })).status).toBe(404);
    expect((await as(alice, getDividend, { ...C(), dividendId: uuid() })).status).toBe(404);
    expect((await as(alice, getPeriod, { ...C(), periodId: uuid() })).status).toBe(404);
    // the Quick corporation's period is not reachable through corporation A's path
    const quickPeriods = (await as(alice, listPeriods, C(corpQ))).json.items as { id: string }[];
    expect((await as(alice, getPeriod, { ...C(), periodId: quickPeriods[0]!.id })).status).toBe(
      404,
    );
    expect((await as(bob, listEmployees, C(corpB))).json.items).toHaveLength(0);
  });
});
