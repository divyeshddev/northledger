// @vitest-environment node
// Phase 3 business API against the real local stack with real sign-ins: every resource is exercised through its route handler
// with the owner, each other role, a user of another workspace and ids from another corporation (tenant and role checks on EVERY
// resource), plus validation and the exactness of decimals.
import { beforeAll, describe, expect, it } from 'vitest';
import pg from 'pg';
import { admin, call, createUser, type CallOptions, type TestUser } from '@/test/api-harness';
import type { RouteHandler } from '@/server/api/guards';
import { POST as createWorkspace } from '@/app/api/v1/workspaces/route';
import { POST as createCorporation } from '@/app/api/v1/workspaces/[workspaceId]/corporations/route';
import { POST as invite } from '@/app/api/v1/workspaces/[workspaceId]/invitations/route';
import { POST as acceptInvitation } from '@/app/api/v1/invitations/accept/route';
import { GET as getMe, PATCH as patchMe } from '@/app/api/v1/me/route';
import {
  GET as getCorporation,
  PATCH as patchCorporation,
} from '@/app/api/v1/corporations/[corporationId]/route';
import {
  GET as listClients,
  POST as createClient,
} from '@/app/api/v1/corporations/[corporationId]/clients/route';
import {
  GET as getClient,
  PATCH as patchClient,
} from '@/app/api/v1/corporations/[corporationId]/clients/[clientId]/route';
import {
  GET as listContacts,
  POST as createContact,
} from '@/app/api/v1/corporations/[corporationId]/clients/[clientId]/contacts/route';
import {
  PATCH as patchContact,
  DELETE as deleteContact,
} from '@/app/api/v1/corporations/[corporationId]/clients/[clientId]/contacts/[contactId]/route';
import {
  GET as clientDocs,
  POST as linkClientDoc,
} from '@/app/api/v1/corporations/[corporationId]/clients/[clientId]/documents/route';
import { DELETE as unlinkClientDoc } from '@/app/api/v1/corporations/[corporationId]/clients/[clientId]/documents/[documentId]/route';
import { GET as clientActivity } from '@/app/api/v1/corporations/[corporationId]/clients/[clientId]/activity/route';
import {
  GET as listContracts,
  POST as createContract,
} from '@/app/api/v1/corporations/[corporationId]/contracts/route';
import { GET as nextNumber } from '@/app/api/v1/corporations/[corporationId]/contracts/next-number/route';
import {
  GET as getContract,
  PATCH as patchContract,
} from '@/app/api/v1/corporations/[corporationId]/contracts/[contractId]/route';
import {
  GET as contractDocs,
  POST as linkContractDoc,
} from '@/app/api/v1/corporations/[corporationId]/contracts/[contractId]/documents/route';
import { DELETE as unlinkContractDoc } from '@/app/api/v1/corporations/[corporationId]/contracts/[contractId]/documents/[documentId]/route';
import { GET as contractActivity } from '@/app/api/v1/corporations/[corporationId]/contracts/[contractId]/activity/route';
import {
  GET as listTime,
  POST as createTime,
} from '@/app/api/v1/corporations/[corporationId]/time-entries/route';
import {
  PATCH as patchTime,
  DELETE as deleteTime,
} from '@/app/api/v1/corporations/[corporationId]/time-entries/[entryId]/route';
import {
  GET as listSuppliers,
  POST as createSupplier,
} from '@/app/api/v1/corporations/[corporationId]/suppliers/route';
import {
  GET as getSupplier,
  PATCH as patchSupplier,
} from '@/app/api/v1/corporations/[corporationId]/suppliers/[supplierId]/route';
import {
  GET as listBanks,
  POST as createBank,
} from '@/app/api/v1/corporations/[corporationId]/bank-accounts/route';
import { PATCH as patchBank } from '@/app/api/v1/corporations/[corporationId]/bank-accounts/[bankAccountId]/route';
import {
  GET as listShareholders,
  POST as createShareholder,
} from '@/app/api/v1/corporations/[corporationId]/shareholders/route';
import { PATCH as patchShareholder } from '@/app/api/v1/corporations/[corporationId]/shareholders/[shareholderId]/route';
import { POST as setHolding } from '@/app/api/v1/corporations/[corporationId]/shareholders/[shareholderId]/holdings/route';
import {
  GET as getOpening,
  PUT as putOpening,
} from '@/app/api/v1/corporations/[corporationId]/opening-balances/route';
import { GET as getTax } from '@/app/api/v1/corporations/[corporationId]/tax-settings/route';
import { POST as setGstReg } from '@/app/api/v1/corporations/[corporationId]/gst-registrations/route';
import { POST as setGstMethod } from '@/app/api/v1/corporations/[corporationId]/gst-methods/route';
import { POST as setPayroll } from '@/app/api/v1/corporations/[corporationId]/payroll-settings/route';
import {
  GET as getOnboarding,
  PUT as putOnboarding,
} from '@/app/api/v1/corporations/[corporationId]/onboarding/route';
import {
  GET as listDocuments,
  POST as createDocument,
} from '@/app/api/v1/corporations/[corporationId]/documents/route';
import {
  GET as getDocument,
  PATCH as patchDocument,
} from '@/app/api/v1/corporations/[corporationId]/documents/[documentId]/route';
import { GET as previewDocument } from '@/app/api/v1/corporations/[corporationId]/documents/[documentId]/preview/route';
import { POST as finalize } from '@/app/api/v1/corporations/[corporationId]/documents/[documentId]/finalize/route';

let alice: TestUser,
  bob: TestUser,
  bookkeeper: TestUser,
  viewer: TestUser,
  adminU: TestUser,
  accountant: TestUser;
let wsA: string, corpA: string, corpB: string;
const C = () => ({ corporationId: corpA });

// The HTTP method of a handler is the name it is exported under; read it from the route modules themselves so a test cannot
// call a handler with the wrong verb.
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

async function setup() {
  [alice, bob, bookkeeper, viewer, adminU, accountant] = (await Promise.all(
    ['alice', 'bob', 'bookkeeper', 'viewer', 'admin', 'accountant'].map(createUser),
  )) as [TestUser, TestUser, TestUser, TestUser, TestUser, TestUser];
  const mk = async (u: TestUser, name: string) => {
    const w = await call(createWorkspace, 'POST', '/workspaces', {
      token: u.token,
      body: { name },
    });
    const c = await call(createCorporation, 'POST', '/x', {
      token: u.token,
      params: { workspaceId: w.json.id },
      body: { legalName: `${name} Corp`, fiscalYearEndMonth: 12, fiscalYearEndDay: 31 },
    });
    expect(c.status).toBe(201);
    return [w.json.id as string, c.json.id as string] as const;
  };
  [wsA, corpA] = await mk(alice, 'Phase3 A');
  [, corpB] = await mk(bob, 'Phase3 B');
  for (const [u, role] of [
    [bookkeeper, 'bookkeeper'],
    [viewer, 'viewer'],
    [adminU, 'admin'],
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
beforeAll(setup, 180_000);

// ids shared by the describe blocks below (created in order)
let clientId: string,
  contactId: string,
  contractId: string,
  fixedId: string,
  entryId: string,
  bankId: string;
let holderId: string, supplierId: string, docId: string, bClientId: string, bContractId: string;

describe('profile and corporation settings', () => {
  it('a user updates their own name and timezone; an unknown key or a bad timezone is refused', async () => {
    expect(
      (
        await call(patchMe, 'PATCH', '/me', {
          token: alice.token,
          body: { fullName: 'Alice Owner', timezone: 'America/Toronto' },
        })
      ).status,
    ).toBe(200);
    expect((await call(getMe, 'GET', '/me', { token: alice.token })).json.user.fullName).toBe(
      'Alice Owner',
    );
    expect(
      (
        await call(patchMe, 'PATCH', '/me', {
          token: alice.token,
          body: { email: 'x@example.test' },
        })
      ).status,
    ).toBe(400);
    expect(
      (await call(patchMe, 'PATCH', '/me', { token: alice.token, body: { timezone: 'Mars/Base' } }))
        .status,
    ).toBe(400);
  });

  it('the owner and an admin edit the business profile; others cannot; camelCase comes back', async () => {
    const body = {
      addressLine1: '1 Main St',
      city: 'Toronto',
      postalCode: 'M5V 1A1',
      industry: 'Software',
      website: 'https://example.test',
      reportingPreference: 'cash',
      invoicesOtherCurrencies: true,
    };
    expect((await as(alice, patchCorporation, C(), { body })).status).toBe(200);
    const g = await as(viewer, getCorporation, C());
    expect(g.status).toBe(200);
    expect(g.json).toMatchObject({
      city: 'Toronto',
      reportingPreference: 'cash',
      invoicesOtherCurrencies: true,
      legalName: 'Phase3 A Corp',
    });
    expect(
      (await as(adminU, patchCorporation, C(), { body: { industry: 'Consulting' } })).status,
    ).toBe(200);
    for (const u of [bookkeeper, accountant, viewer])
      expect((await as(u, patchCorporation, C(), { body: { industry: 'x' } })).status, 'role').toBe(
        403,
      );
    expect((await as(alice, patchCorporation, C(), { body: { website: 'ftp://x' } })).status).toBe(
      400,
    );
    expect((await as(alice, patchCorporation, C(), { body: { onboardingSteps: {} } })).status).toBe(
      400,
    );
  });
});

describe('clients and contacts', () => {
  it('creates a client with a first contact; money-free fields round-trip; list, search and filter work', async () => {
    const r = await as(bookkeeper, createClient, C(), {
      body: {
        name: 'Acme Ltd',
        email: 'ap@acme.test',
        paymentTermsDays: 45,
        contact: { name: 'Pat Payer', email: 'pat@acme.test' },
      },
    });
    expect(r.status).toBe(201);
    clientId = r.json.id;
    expect(r.json).toMatchObject({
      name: 'Acme Ltd',
      paymentTermsDays: 45,
      currency: 'CAD',
      status: 'active',
    });
    const l = await as(viewer, listClients, C(), { query: '?q=acme' });
    expect(l.json.total).toBe(1);
    expect(l.json.items[0].primaryContact.name).toBe('Pat Payer');
    expect((await as(viewer, listClients, C(), { query: '?q=nomatch' })).json.items).toEqual([]);
    expect((await as(viewer, listClients, C(), { query: '?q=a%2Cid.neq.0' })).status).toBe(200); // a filter cannot be injected through the search term
    expect((await as(viewer, listClients, C(), { query: '?limit=0' })).status).toBe(400);
  });

  it('roles: viewer and accountant read but cannot write; the bookkeeper writes but cannot archive; the admin can', async () => {
    for (const u of [viewer, accountant]) {
      expect((await as(u, createClient, C(), { body: { name: 'X' } })).status).toBe(403);
      expect(
        (await as(u, patchClient, { ...C(), clientId }, { body: { notes: 'x' } })).status,
      ).toBe(403);
      expect((await as(u, getClient, { ...C(), clientId })).status).toBe(200);
    }
    expect(
      (await as(bookkeeper, patchClient, { ...C(), clientId }, { body: { notes: 'hello' } }))
        .status,
    ).toBe(200);
    const arch = await as(
      bookkeeper,
      patchClient,
      { ...C(), clientId },
      { body: { status: 'archived' } },
    );
    expect(arch.status).toBe(403);
    expect(arch.json.message).toMatch(/Owner or Admin/);
    expect(
      (await as(adminU, patchClient, { ...C(), clientId }, { body: { status: 'archived' } }))
        .status,
    ).toBe(200);
    expect(
      (await as(viewer, listClients, C())).json.items.map((c: { id: string }) => c.id),
    ).not.toContain(clientId);
    expect((await as(viewer, listClients, C(), { query: '?status=archived' })).json.total).toBe(1);
    expect(
      (await as(adminU, patchClient, { ...C(), clientId }, { body: { status: 'active' } })).status,
    ).toBe(200);
  });

  it('validation: bad email, unknown and tenant keys, empty patch, wrong types', async () => {
    for (const body of [
      { name: 'X', email: 'nope' },
      { name: '' },
      { name: 'X', corporationId: corpB },
      { name: 'X', paymentTermsDays: 9999 },
      { name: 'X', status: 'deleted' },
      { name: 'X', website: 'javascript:alert(1)' },
    ]) {
      const r = await as(alice, createClient, C(), { body });
      expect(r.status, JSON.stringify(body)).toBe(400);
      expect(r.json.code).toBe('invalid_request');
    }
    expect((await as(alice, patchClient, { ...C(), clientId }, { body: {} })).status).toBe(400);
    expect(
      (await as(alice, patchClient, { ...C(), clientId }, { body: { workspaceId: 'x' } })).status,
    ).toBe(400);
  });

  it('contacts: one primary at a time, promote on delete, cross-client ids are 404', async () => {
    const second = await as(
      bookkeeper,
      createContact,
      { ...C(), clientId },
      { body: { name: 'Second' } },
    );
    expect(second.status).toBe(201);
    contactId = second.json.id;
    expect(
      (await as(viewer, listContacts, { ...C(), clientId })).json.items.filter(
        (c: { isPrimary: boolean }) => c.isPrimary,
      ),
    ).toHaveLength(1);
    expect(
      (
        await as(
          bookkeeper,
          patchContact,
          { ...C(), clientId, contactId },
          { body: { isPrimary: true } },
        )
      ).status,
    ).toBe(200);
    const list = (await as(viewer, listContacts, { ...C(), clientId })).json.items;
    expect(
      list.filter((c: { isPrimary: boolean }) => c.isPrimary).map((c: { name: string }) => c.name),
    ).toEqual(['Second']);
    expect(
      (
        await as(
          bookkeeper,
          patchContact,
          { ...C(), clientId, contactId },
          { body: { isPrimary: false } },
        )
      ).status,
    ).toBe(400);
    expect((await as(bookkeeper, deleteContact, { ...C(), clientId, contactId })).status).toBe(200);
    expect(
      (await as(viewer, listContacts, { ...C(), clientId })).json.items.filter(
        (c: { isPrimary: boolean }) => c.isPrimary,
      ),
    ).toHaveLength(1);
    expect((await as(viewer, deleteContact, { ...C(), clientId, contactId })).status).toBe(403);
    expect((await as(bookkeeper, deleteContact, { ...C(), clientId, contactId })).status).toBe(404);
  });
});

describe('every corporation route refuses another workspace', () => {
  it('calls EVERY handler under /corporations/[corporationId] as a user of another workspace: always 404', async () => {
    const handlers: [string, string, RouteHandler][] = [];
    for (const [file, mod] of Object.entries(routeModules)) {
      if (!file.includes('[corporationId]')) continue;
      for (const [name, fn] of Object.entries(mod))
        if (['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(name))
          handlers.push([file, name, fn as RouteHandler]);
    }
    expect(handlers.length).toBeGreaterThanOrEqual(45); // the glob is not vacuous
    const id = crypto.randomUUID();
    const params = {
      corporationId: corpA,
      clientId: id,
      contactId: id,
      contractId: id,
      entryId: id,
      supplierId: id,
      bankAccountId: id,
      shareholderId: id,
      documentId: id,
    };
    for (const [file, method, handler] of handlers) {
      const r = await call(handler, method, '/', {
        token: bob.token,
        params,
        ...(method === 'GET' || method === 'DELETE' ? {} : { body: {} }),
      });
      expect(r.status, `${method} ${file}`).toBe(404);
    }
  });
});

describe('tenant isolation on every Phase 3 route', () => {
  beforeAll(async () => {
    const c = await as(bob, createClient, { corporationId: corpB }, { body: { name: 'B Client' } });
    bClientId = c.json.id;
    const k = await as(
      bob,
      createContract,
      { corporationId: corpB },
      {
        body: {
          clientId: bClientId,
          contractNumber: 'C-0001',
          title: 'B work',
          contractType: 'fixed',
          billingModel: 'fixed',
          fixedAmount: '100.00',
        },
      },
    );
    expect(k.status).toBe(201);
    bContractId = k.json.id;
  });

  it("another workspace's user gets 404 on every corporation route (never 403, never data)", async () => {
    const h: [RouteHandler, string, Record<string, string>][] = [
      [getCorporation, 'GET', {}],
      [listClients, 'GET', {}],
      [getClient, 'GET', { clientId }],
      [listContacts, 'GET', { clientId }],
      [clientDocs, 'GET', { clientId }],
      [clientActivity, 'GET', { clientId }],
      [listContracts, 'GET', {}],
      [nextNumber, 'GET', {}],
      [listTime, 'GET', {}],
      [listSuppliers, 'GET', {}],
      [listBanks, 'GET', {}],
      [listShareholders, 'GET', {}],
      [getOpening, 'GET', {}],
      [getTax, 'GET', {}],
      [getOnboarding, 'GET', {}],
      [listDocuments, 'GET', {}],
    ];
    for (const [handler, method, extra] of h) {
      const r = await as(bob, handler, { ...C(), ...extra });
      expect(r.status, `${method} ${Object.keys(extra).join()}`).toBe(404);
    }
    for (const [handler, extra, body] of [
      [createClient, {}, { name: 'x' }],
      [createSupplier, {}, { name: 'x' }],
      [createBank, {}, { name: 'x', accountType: 'chequing' }],
      [setGstReg, {}, { registered: false, effectiveFrom: '2026-01-01' }],
      [putOnboarding, {}, { step: 'tax', state: 'done' }],
    ] as [RouteHandler, Record<string, string>, unknown][]) {
      expect((await as(bob, handler, { ...C(), ...extra }, { body })).status).toBe(404);
    }
  });

  it("ids of another corporation inside my own corporation's path are 404, for read and write", async () => {
    expect((await as(alice, getClient, { ...C(), clientId: bClientId })).status).toBe(404);
    expect(
      (await as(alice, patchClient, { ...C(), clientId: bClientId }, { body: { notes: 'x' } }))
        .status,
    ).toBe(404);
    expect((await as(alice, getContract, { ...C(), contractId: bContractId })).status).toBe(404);
    expect(
      (
        await as(
          alice,
          patchContract,
          { ...C(), contractId: bContractId },
          { body: { title: 'x' } },
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await as(alice, createContract, C(), {
          body: {
            clientId: bClientId,
            contractNumber: 'X-1',
            title: 'x',
            contractType: 'fixed',
            billingModel: 'fixed',
            fixedAmount: '1.00',
          },
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await as(alice, createTime, C(), {
          body: {
            contractId: bContractId,
            date: '2026-11-02',
            quantity: '1',
            unit: 'hours',
            billable: false,
          },
        })
      ).status,
    ).toBe(404);
    expect(
      (await as(alice, createContact, { ...C(), clientId: bClientId }, { body: { name: 'x' } }))
        .status,
    ).toBe(400);
    expect((await as(alice, clientActivity, { ...C(), clientId: bClientId })).json.items).toEqual(
      [],
    );
    expect((await as(alice, getClient, { ...C(), clientId: 'not-a-uuid' })).status).toBe(404);
    // and B's data never appears in A's lists
    expect(JSON.stringify((await as(alice, listClients, C())).json)).not.toContain('B Client');
    expect(JSON.stringify((await as(alice, listContracts, C())).json)).not.toContain('B work');
  });
});

describe('contracts', () => {
  const terms = {
    contractNumber: 'C-0001',
    title: 'Platform work',
    contractType: 'hourly',
    billingModel: 'time_hours',
    hourlyRate: '150.00',
    startDate: '2026-01-01',
    endDate: '2026-12-31',
    renewalReminderDays: 30,
  };

  it('suggests the next number, creates an hourly contract and returns exact decimal strings', async () => {
    expect((await as(viewer, nextNumber, C())).json.contractNumber).toBe('C-0001');
    const r = await as(adminU, createContract, C(), {
      body: { clientId, ...terms, expectedHours: '120.5' },
    });
    expect(r.status).toBe(201);
    contractId = r.json.id;
    expect(r.json).toMatchObject({
      hourlyRate: '150.00',
      expectedHours: '120.50',
      status: 'draft',
      billingModel: 'time_hours',
      currency: 'CAD',
    });
    expect((await as(viewer, nextNumber, C())).json.contractNumber).toBe('C-0002');
    const f = await as(alice, createContract, C(), {
      body: {
        clientId,
        contractNumber: 'C-0002',
        title: 'Fixed',
        contractType: 'fixed',
        billingModel: 'fixed',
        fixedAmount: '9000.1',
      },
    });
    expect(f.status).toBe(201);
    fixedId = f.json.id;
    expect(f.json.fixedAmount).toBe('9000.10');
  });

  it('refuses duplicates, wrong rates, mismatched type and model, floats and out-of-range values', async () => {
    const dup = await as(alice, createContract, C(), { body: { clientId, ...terms } });
    expect(dup.status).toBe(409);
    expect(dup.json.message).toMatch(/already exists/);
    for (const body of [
      { ...terms, contractNumber: 'X1', hourlyRate: undefined },
      { ...terms, contractNumber: 'X2', contractType: 'fixed' },
      { ...terms, contractNumber: 'X3', hourlyRate: 150 },
      { ...terms, contractNumber: 'X4', hourlyRate: '150.999' },
      { ...terms, contractNumber: 'X5', endDate: '2025-12-31' },
      { ...terms, contractNumber: 'X6', recurringCadence: 'custom' },
    ])
      expect(
        (await as(alice, createContract, C(), { body: { clientId, ...body } })).status,
        JSON.stringify(body),
      ).toBe(400);
  });

  it('roles: owner and admin write; bookkeeper, accountant and viewer read only', async () => {
    for (const u of [bookkeeper, accountant, viewer]) {
      expect(
        (await as(u, createContract, C(), { body: { clientId, ...terms, contractNumber: 'R1' } }))
          .status,
      ).toBe(403);
      expect(
        (await as(u, patchContract, { ...C(), contractId }, { body: { title: 'x' } })).status,
      ).toBe(403);
      expect((await as(u, getContract, { ...C(), contractId })).status).toBe(200);
      expect((await as(u, listContracts, C())).json.total).toBeGreaterThanOrEqual(2);
    }
  });

  it('PATCH merges and applies the domain rules to the result; status moves follow the transitions', async () => {
    const bad = await as(
      alice,
      patchContract,
      { ...C(), contractId },
      { body: { billingModel: 'fixed', contractType: 'fixed' } },
    );
    expect(bad.status).toBe(400);
    expect(bad.json.message).toMatch(/does not use this amount|Enter the amount/);
    const ok = await as(
      alice,
      patchContract,
      { ...C(), contractId },
      { body: { hourlyRate: '175.50', title: 'Platform work v2' } },
    );
    expect(ok.status).toBe(200);
    expect(ok.json.hourlyRate).toBe('175.50');
    expect(
      (await as(alice, patchContract, { ...C(), contractId }, { body: { status: 'active' } }))
        .status,
    ).toBe(200);
    expect(
      (await as(alice, patchContract, { ...C(), contractId }, { body: { status: 'draft' } }))
        .status,
    ).toBe(400);
    expect(
      (await as(alice, patchContract, { ...C(), contractId }, { body: { endDate: '2025-01-01' } }))
        .status,
    ).toBe(400);
  });

  it('the client page lists its contracts; activity needs audit.read', async () => {
    const c = await as(viewer, getClient, { ...C(), clientId });
    expect(c.json.contracts.map((k: { id: string }) => k.id)).toContain(contractId);
    expect((await as(bookkeeper, contractActivity, { ...C(), contractId })).status).toBe(403);
    expect((await as(viewer, clientActivity, { ...C(), clientId })).status).toBe(403);
    for (const u of [alice, adminU, accountant]) {
      const a = await as(u, contractActivity, { ...C(), contractId });
      expect(a.status).toBe(200);
      expect(a.json.items.length).toBeGreaterThan(0);
      expect(a.json.items.some((i: { summary: string }) => /Contract added/.test(i.summary))).toBe(
        true,
      );
    }
    const ca = await as(alice, clientActivity, { ...C(), clientId });
    expect(ca.json.items.map((i: { summary: string }) => i.summary)).toEqual(
      expect.arrayContaining(['Client added', 'Contract added', 'Contact added']),
    );
    expect(ca.json.items[0].actorName).toBeTruthy();
  });
});

describe('time entries', () => {
  it('creates, replays idempotently, lists with filters and totals exactly', async () => {
    const key = crypto.randomUUID();
    const body = {
      contractId,
      date: '2026-11-02',
      quantity: '7.5',
      unit: 'hours',
      description: 'Build',
      clientRequestId: key,
    };
    const a = await as(bookkeeper, createTime, C(), { body });
    expect(a.status).toBe(201);
    entryId = a.json.id;
    expect(a.json).toMatchObject({ quantity: '7.50', status: 'unbilled', isBillable: true });
    const again = await as(bookkeeper, createTime, C(), { body });
    expect(again.status).toBe(200);
    expect(again.json.id).toBe(entryId);
    await as(alice, createTime, C(), {
      body: { contractId, date: '2026-11-03', quantity: '0.1', unit: 'hours' },
    });
    await as(alice, createTime, C(), {
      body: { contractId, date: '2026-11-03', quantity: '0.2', unit: 'hours', billable: false },
    });
    const all = await as(viewer, listTime, C(), { query: '?from=2026-11-01&to=2026-11-30' });
    expect(all.json.total).toBe(3);
    const q = all.json.items.reduce(
      (s: number, e: { quantity: string }) => s + Number(e.quantity),
      0,
    );
    expect(Math.round(q * 100)).toBe(780); // 7.5 + 0.1 + 0.2 without float drift once rounded to cents
    expect((await as(viewer, listTime, C(), { query: '?billable=false' })).json.total).toBe(1);
    expect(
      (await as(viewer, listTime, C(), { query: '?from=2026-11-03&to=2026-11-03' })).json.total,
    ).toBe(2);
    expect(
      (await as(viewer, listTime, C(), { query: `?contractId=${bContractId}` })).json.total,
    ).toBe(0);
  });

  it('enforces units, billability, sizes and dates', async () => {
    const e = (over: object) => ({
      contractId,
      date: '2026-11-04',
      quantity: '1',
      unit: 'hours',
      ...over,
    });
    const unit = await as(alice, createTime, C(), { body: e({ unit: 'days' }) });
    expect(unit.status).toBe(400);
    expect(unit.json.message).toMatch(/hour/);
    expect((await as(alice, createTime, C(), { body: e({ quantity: '25' }) })).status).toBe(400);
    expect((await as(alice, createTime, C(), { body: e({ quantity: '0' }) })).status).toBe(400);
    expect((await as(alice, createTime, C(), { body: e({ quantity: 7.5 }) })).status).toBe(400);
    expect((await as(alice, createTime, C(), { body: e({ date: '2026-02-30' }) })).status).toBe(
      400,
    );
    expect((await as(alice, createTime, C(), { body: e({ status: 'invoiced' }) })).status).toBe(
      400,
    );
    const billableFixed = await as(alice, createTime, C(), {
      body: e({ contractId: fixedId, billable: true }),
    });
    expect(billableFixed.status).toBe(400);
    expect(billableFixed.json.message).toMatch(/non-billable/);
    expect(
      (await as(alice, createTime, C(), { body: e({ contractId: fixedId, billable: false }) }))
        .status,
    ).toBe(201);
  });

  it('roles: owner, admin and bookkeeper write; accountant and viewer read only', async () => {
    for (const u of [accountant, viewer]) {
      expect(
        (
          await as(u, createTime, C(), {
            body: { contractId, date: '2026-11-05', quantity: '1', unit: 'hours' },
          })
        ).status,
      ).toBe(403);
      expect(
        (await as(u, patchTime, { ...C(), entryId }, { body: { quantity: '2' } })).status,
      ).toBe(403);
      expect((await as(u, deleteTime, { ...C(), entryId })).status).toBe(403);
    }
    const p = await as(
      adminU,
      patchTime,
      { ...C(), entryId },
      { body: { quantity: '8', billable: false } },
    );
    expect(p.status).toBe(200);
    expect(p.json).toMatchObject({ quantity: '8.00', status: 'non_billable', isBillable: false });
    expect((await as(bookkeeper, deleteTime, { ...C(), entryId })).status).toBe(200);
    expect((await as(bookkeeper, deleteTime, { ...C(), entryId })).status).toBe(404);
  });
});

describe('suppliers', () => {
  it('creates, lists, searches, rejects duplicates, and restricts archiving', async () => {
    const r = await as(bookkeeper, createSupplier, C(), {
      body: { name: 'Staples Canada', taxNumber: '123456789RT0001' },
    });
    expect(r.status).toBe(201);
    supplierId = r.json.id;
    expect(
      (await as(bookkeeper, createSupplier, C(), { body: { name: 'staples canada' } })).status,
    ).toBe(409);
    expect((await as(viewer, listSuppliers, C(), { query: '?q=stapl' })).json.total).toBe(1);
    expect((await as(viewer, getSupplier, { ...C(), supplierId })).status).toBe(200);
    for (const u of [viewer, accountant])
      expect((await as(u, createSupplier, C(), { body: { name: 'No' } })).status).toBe(403);
    expect(
      (
        await as(
          bookkeeper,
          patchSupplier,
          { ...C(), supplierId },
          { body: { status: 'archived' } },
        )
      ).status,
    ).toBe(403);
    expect(
      (await as(adminU, patchSupplier, { ...C(), supplierId }, { body: { status: 'archived' } }))
        .status,
    ).toBe(200);
    expect((await as(viewer, listSuppliers, C())).json.total).toBe(0);
    expect((await as(bob, getSupplier, { corporationId: corpB, supplierId })).status).toBe(404);
  });
});

describe('bank accounts and shareholders', () => {
  it('bank accounts hold the last four digits only; roles follow the matrix', async () => {
    expect((await as(viewer, listBanks, C())).status).toBe(403);
    expect(
      (await as(bookkeeper, createBank, C(), { body: { name: 'X', accountType: 'chequing' } }))
        .status,
    ).toBe(403);
    const full = await as(alice, createBank, C(), {
      body: { name: 'Main', accountType: 'chequing', lastFour: '1234567890' },
    });
    expect(full.status).toBe(400);
    expect(full.json.message).toMatch(/last four/);
    const r = await as(accountant, createBank, C(), {
      body: {
        name: 'Main chequing',
        accountType: 'chequing',
        institution: 'RBC',
        lastFour: '1234',
      },
    });
    expect(r.status).toBe(201);
    bankId = r.json.id;
    expect((await as(bookkeeper, listBanks, C())).json.items).toHaveLength(1);
    expect(
      (
        await as(alice, createBank, C(), {
          body: { name: 'main CHEQUING', accountType: 'savings' },
        })
      ).status,
    ).toBe(409);
    expect(
      (
        await as(
          adminU,
          patchBank,
          { ...C(), bankAccountId: bankId },
          { body: { status: 'archived' } },
        )
      ).status,
    ).toBe(200);
  });

  it('shareholders and dated holdings; the advisory is information; bookkeeper and viewer see nothing', async () => {
    const r = await as(alice, createShareholder, C(), {
      body: {
        name: 'Sam Owner',
        holding: {
          shareClass: 'Common',
          isVoting: true,
          ownershipPercentage: '40',
          effectiveFrom: '2026-01-01',
        },
      },
    });
    expect(r.status).toBe(201);
    holderId = r.json.id;
    expect(
      (
        await as(alice, createShareholder, C(), {
          body: {
            name: 'Bad',
            holding: {
              shareClass: 'Common',
              ownershipPercentage: '140',
              effectiveFrom: '2026-01-01',
            },
          },
        })
      ).status,
    ).toBe(400);
    expect(
      (await as(accountant, createShareholder, C(), { body: { name: 'Alex Co-owner' } })).status,
    ).toBe(201);
    const l = await as(accountant, listShareholders, C());
    expect(l.json.items).toHaveLength(2);
    expect(l.json.advisories[0]).toMatch(/Common.*40\.00%.*not 100%/);
    for (const u of [bookkeeper, viewer])
      expect((await as(u, listShareholders, C())).status).toBe(403);
    expect((await as(bookkeeper, createShareholder, C(), { body: { name: 'No' } })).status).toBe(
      403,
    );
    const ch = await as(
      alice,
      setHolding,
      { ...C(), shareholderId: holderId },
      { body: { shareClass: 'Common', ownershipPercentage: '60.5', effectiveFrom: '2026-07-01' } },
    );
    expect(ch.status).toBe(201);
    const after = (await as(alice, listShareholders, C())).json.items.find(
      (s: { id: string }) => s.id === holderId,
    );
    expect(
      after.holdings.map(
        (h: { ownershipPercentage: string; effectiveTo: string | null }) =>
          `${h.ownershipPercentage}:${h.effectiveTo}`,
      ),
    ).toEqual(['60.5000:null', '40.0000:2026-06-30']);
    const back = await as(
      alice,
      setHolding,
      { ...C(), shareholderId: holderId },
      { body: { shareClass: 'Common', ownershipPercentage: '10', effectiveFrom: '2026-03-01' } },
    );
    expect(back.status).toBe(400);
    expect(back.json.message).toMatch(/must not be before/);
    expect(
      (
        await as(
          bob,
          setHolding,
          { corporationId: corpB, shareholderId: holderId },
          {
            body: { shareClass: 'Common', ownershipPercentage: '10', effectiveFrom: '2026-03-01' },
          },
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await as(
          adminU,
          patchShareholder,
          { ...C(), shareholderId: holderId },
          { body: { name: 'Samuel Owner' } },
        )
      ).status,
    ).toBe(200);
  });
});

describe('GST/HST, payroll and onboarding', () => {
  it('registration, method (only on a reporting-period start) and payroll history; Owner and Admin only', async () => {
    const reg = {
      registered: true,
      gstHstNumber: '123456789RT0001',
      filingFrequency: 'quarterly',
      effectiveFrom: '2026-01-01',
    };
    for (const u of [bookkeeper, accountant, viewer])
      expect((await as(u, setGstReg, C(), { body: reg })).status).toBe(403);
    expect((await as(alice, setGstReg, C(), { body: reg })).status).toBe(201);
    const badMethod = await as(alice, setGstMethod, C(), {
      body: { method: 'quick', effectiveFrom: '2026-02-01' },
    });
    expect(badMethod.status).toBe(400);
    expect(badMethod.json.message).toMatch(/first day of a reporting period/);
    expect(
      (
        await as(adminU, setGstMethod, C(), {
          body: { method: 'quick', effectiveFrom: '2026-04-01' },
        })
      ).status,
    ).toBe(201);
    expect(
      (
        await as(alice, setPayroll, C(), {
          body: {
            payrollAccountStatus: 'registered',
            remitterType: 'quarterly',
            effectiveFrom: '2026-01-01',
          },
        })
      ).status,
    ).toBe(201);
    expect(
      (await as(alice, setGstReg, C(), { body: { ...reg, effectiveFrom: '2025-06-01' } })).status,
    ).toBe(400);
    const t = await as(viewer, getTax, C());
    expect(t.status).toBe(200);
    expect(t.json.gstRegistrations).toHaveLength(1);
    expect(t.json.gstMethods[0]).toMatchObject({
      method: 'quick',
      effectiveFrom: '2026-04-01',
      effectiveTo: null,
    });
    expect(t.json.payrollSettings[0].payrollAccountStatus).toBe('registered');
  });

  it('onboarding progress follows the data, steps can be skipped and reopened, and only Owner and Admin use it', async () => {
    const before = await as(alice, getOnboarding, C());
    expect(before.status).toBe(200);
    const byKey = Object.fromEntries(
      before.json.steps.map((s: { key: string; status: string }) => [s.key, s.status]),
    );
    expect(byKey).toMatchObject({
      profile: 'done',
      shareholders: 'done',
      tax: 'done',
      banks: 'done',
      first_client: 'done',
      first_contract: 'done',
      opening_balances: 'open',
    });
    expect(before.json.nextKey).toBe('opening_balances');
    expect(
      (
        await as(alice, putOnboarding, C(), {
          body: { step: 'opening_balances', state: 'skipped' },
        })
      ).status,
    ).toBe(200);
    const after = await as(alice, getOnboarding, C());
    expect(after.json.complete).toBe(true);
    expect(
      (await as(alice, putOnboarding, C(), { body: { step: 'opening_balances', state: 'open' } }))
        .status,
    ).toBe(200);
    expect(
      (await as(alice, putOnboarding, C(), { body: { step: 'bogus', state: 'done' } })).status,
    ).toBe(400);
    for (const u of [bookkeeper, accountant, viewer]) {
      expect((await as(u, getOnboarding, C())).status).toBe(403);
      expect(
        (await as(u, putOnboarding, C(), { body: { step: 'tax', state: 'done' } })).status,
      ).toBe(403);
    }
  });
});

describe('opening balances', () => {
  it('saves a draft with exact decimal strings; the accountant may; the bookkeeper and viewer may not', async () => {
    const body = {
      asOfDate: '2026-01-01',
      deferredToAccountant: false,
      lines: [
        { lineType: 'bank_balance', amount: '12345678901234567.89', bankAccountId: bankId },
        { lineType: 'receivables', amount: '300' },
        {
          lineType: 'shareholder_loan_owed_to_shareholder',
          amount: '50.5',
          shareholderId: holderId,
        },
      ],
    };
    const saved = await as(accountant, putOpening, C(), { body });
    expect(saved.status, JSON.stringify(saved.json)).toBe(200);
    const g = await as(accountant, getOpening, C());
    expect(g.json.set).toMatchObject({
      asOfDate: '2026-01-01',
      status: 'draft',
      deferredToAccountant: false,
    });
    expect(g.json.set.lines.map((l: { amount: string }) => l.amount).sort()).toEqual([
      '12345678901234567.89',
      '300.00',
      '50.50',
    ]);
    expect((await as(bookkeeper, putOpening, C(), { body })).status).toBe(403);
    expect((await as(viewer, getOpening, C())).status).toBe(403);
    expect(
      (
        await as(alice, putOpening, C(), {
          body: { ...body, lines: [{ lineType: 'receivables', amount: '1.005' }] },
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await as(alice, putOpening, C(), {
          body: { ...body, lines: [{ lineType: 'bank_balance', amount: '5' }] },
        })
      ).status,
    ).toBe(400);
    const foreign = await as(alice, putOpening, C(), {
      body: {
        asOfDate: '2026-01-01',
        lines: [{ lineType: 'bank_balance', amount: '5', bankAccountId: crypto.randomUUID() }],
      },
    });
    expect(foreign.status).toBe(400);
    expect(
      (
        await as(alice, putOpening, C(), {
          body: { asOfDate: '2026-01-01', deferredToAccountant: true, lines: [] },
        })
      ).status,
    ).toBe(200);
    expect((await as(alice, getOpening, C())).json.set.lines).toEqual([]);
  });
});

describe('documents: library, links, preview', () => {
  async function upload(name: string, type = 'receipt') {
    const c = await as(alice, createDocument, C(), {
      body: {
        fileName: name,
        contentType: 'application/pdf',
        fileSize: 15,
        documentType: type,
        isSensitive: false,
      },
    });
    expect(c.status).toBe(201);
    const up = await alice.client.storage
      .from('documents')
      .uploadToSignedUrl(
        c.json.upload.path,
        c.json.upload.token,
        new Blob([Buffer.from('%PDF-1.4\n%test\n')], { type: 'application/pdf' }),
        { contentType: 'application/pdf' },
      );
    expect(up.error).toBeNull();
    expect((await as(alice, finalize, { ...C(), documentId: c.json.id })).status).toBe(200);
    return c.json.id as string;
  }

  it('upload, rename, retype, tag, search and filter; archive and restore', async () => {
    docId = await upload('insurance-policy.pdf');
    const second = await upload('office-lease.pdf', 'contract');
    expect(
      (
        await as(
          bookkeeper,
          patchDocument,
          { ...C(), documentId: docId },
          {
            body: {
              fileName: 'policy-2026.pdf',
              documentType: 'insurance',
              tags: [' Policy ', 'policy', '2026'],
              description: 'Renewal in March',
            },
          },
        )
      ).status,
    ).toBe(200);
    for (const u of [viewer])
      expect(
        (await as(u, patchDocument, { ...C(), documentId: docId }, { body: { tags: ['x'] } }))
          .status,
      ).toBe(403);
    const d = await as(viewer, getDocument, { ...C(), documentId: docId });
    expect(d.json).toMatchObject({
      fileName: 'policy-2026.pdf',
      documentType: 'insurance',
      tags: ['2026', 'policy'],
    });
    expect((await as(viewer, listDocuments, C(), { query: '?q=policy' })).json.total).toBe(1);
    expect((await as(viewer, listDocuments, C(), { query: '?q=renewal' })).json.total).toBe(1);
    expect((await as(viewer, listDocuments, C(), { query: '?tag=policy' })).json.total).toBe(1);
    expect(
      (await as(viewer, listDocuments, C(), { query: '?type=contract' })).json.items.map(
        (x: { id: string }) => x.id,
      ),
    ).toEqual([second]);
    expect(
      (
        await as(
          alice,
          patchDocument,
          { ...C(), documentId: docId },
          { body: { tags: ['bad,tag'] } },
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await as(
          alice,
          patchDocument,
          { ...C(), documentId: docId },
          { body: { status: 'available' } },
        )
      ).status,
    ).toBe(400);
    expect(
      (await as(alice, patchDocument, { ...C(), documentId: docId }, { body: { archived: true } }))
        .status,
    ).toBe(200);
    expect(
      (await as(viewer, listDocuments, C())).json.items.map((x: { id: string }) => x.id),
    ).not.toContain(docId);
    expect((await as(viewer, listDocuments, C(), { query: '?status=archived' })).json.total).toBe(
      1,
    );
    expect(
      (await as(alice, patchDocument, { ...C(), documentId: docId }, { body: { archived: false } }))
        .status,
    ).toBe(200);
  });

  it('links to a client and a contract, shows them back, and unlinks; another corporation cannot', async () => {
    expect(
      (await as(bookkeeper, linkClientDoc, { ...C(), clientId }, { body: { documentId: docId } }))
        .status,
    ).toBe(201);
    expect(
      (await as(bookkeeper, linkClientDoc, { ...C(), clientId }, { body: { documentId: docId } }))
        .status,
    ).toBe(409);
    expect(
      (await as(alice, linkContractDoc, { ...C(), contractId }, { body: { documentId: docId } }))
        .status,
    ).toBe(201);
    expect(
      (await as(viewer, clientDocs, { ...C(), clientId })).json.items.map(
        (x: { id: string }) => x.id,
      ),
    ).toEqual([docId]);
    expect((await as(viewer, contractDocs, { ...C(), contractId })).json.items).toHaveLength(1);
    expect(
      (await as(viewer, listDocuments, C(), { query: `?clientId=${clientId}` })).json.total,
    ).toBe(1);
    expect(
      (await as(viewer, listDocuments, C(), { query: `?contractId=${fixedId}` })).json.total,
    ).toBe(0);
    const d = await as(viewer, getDocument, { ...C(), documentId: docId });
    expect(d.json.clients[0].name).toBe('Acme Ltd');
    expect(d.json.contracts[0].contractNumber).toBe('C-0001');
    expect(
      (await as(viewer, linkClientDoc, { ...C(), clientId }, { body: { documentId: docId } }))
        .status,
    ).toBe(403);
    expect(
      (
        await as(
          alice,
          linkClientDoc,
          { ...C(), clientId: bClientId },
          { body: { documentId: docId } },
        )
      ).status,
    ).toBe(400);
    expect((await as(bob, getDocument, { corporationId: corpB, documentId: docId })).status).toBe(
      404,
    );
    expect(
      (await as(bookkeeper, unlinkClientDoc, { ...C(), clientId, documentId: docId })).status,
    ).toBe(200);
    expect(
      (await as(bookkeeper, unlinkClientDoc, { ...C(), clientId, documentId: docId })).status,
    ).toBe(404);
    expect(
      (await as(alice, unlinkContractDoc, { ...C(), contractId, documentId: docId })).status,
    ).toBe(200);
  });

  it('preview streams the stored bytes with the stored type and hardening headers, after the tenant and sensitivity checks', async () => {
    const r = await previewHandler(alice, docId);
    expect(r.status).toBe(200);
    expect(r.headers.get('content-type')).toBe('application/pdf');
    expect(r.headers.get('x-content-type-options')).toBe('nosniff');
    expect(r.headers.get('content-security-policy')).toContain("default-src 'none'");
    expect(r.headers.get('content-disposition')).toContain('inline');
    expect(r.text.startsWith('%PDF-')).toBe(true);
    expect((await previewHandler(bob, docId, corpB)).status).toBe(404);
    expect((await previewHandler(alice, crypto.randomUUID())).status).toBe(404);
  });
});

async function previewHandler(u: TestUser, documentId: string, corporationId = corpA) {
  const res = await previewDocument(
    new Request('http://localhost:3000/api/v1/x', {
      headers: { authorization: `Bearer ${u.token}` },
    }),
    { params: Promise.resolve({ corporationId, documentId }) },
  );
  return { status: res.status, headers: res.headers, text: await res.text() };
}

describe('ledger period errors reach the API as plain conflicts', () => {
  it('an opening-balance date in a locked period is a 409 with a plain message, not a 500', async () => {
    const pool = new pg.Pool({ connectionString: process.env.NL_DB_URL });
    try {
      const q = await pool.query(
        'select id, period_start from ledger.fiscal_periods where corporation_id = $1 and current_date between period_start and period_end',
        [corpA],
      );
      const { id: periodId, period_start: start } = q.rows[0] as { id: string; period_start: Date };
      const lock = await admin().schema('workflow').rpc('lock_period', {
        p_actor_user_id: alice.id,
        p_corporation_id: corpA,
        p_period_id: periodId,
        p_reason: 'api test',
      });
      expect(lock.error).toBeNull();
      const date = `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}-${String(start.getDate()).padStart(2, '0')}`;
      const r = await as(alice, putOpening, C(), {
        body: { asOfDate: date, deferredToAccountant: false, lines: [] },
      });
      expect(r.status).toBe(409);
      expect(r.json.code).toBe('period_locked');
      expect(r.json.message).toMatch(/locked period/);
      // a date in an open period still saves
      expect(
        (
          await as(alice, putOpening, C(), {
            body: { asOfDate: '2026-01-01', deferredToAccountant: false, lines: [] },
          })
        ).status,
      ).toBe(200);
    } finally {
      await pool.end();
    }
  });
});
