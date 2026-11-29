// @vitest-environment node
// Phase 8: the core journey performed ONLY through the typed API client with a bearer token and no browser: sign in (a real
// Supabase access token), create the corporation and its basics, a time entry, an expense with a receipt (signed upload, as a
// native client would do it), an invoice, a payment and the dashboard; plus retry-safety (Idempotency-Key replay), incremental
// sync (updatedSince) and device-token registration. The client's fetch is routed to the real route handlers.
import { beforeAll, describe, expect, it } from 'vitest';
import { createApiClient, createEndpoints } from '@northledger/api-client';
import { responseSchemas } from '@northledger/validation';
import { createUser, type TestUser } from '@/test/api-harness';

const modules = import.meta.glob('../../app/api/v1/**/route.ts', { eager: true }) as Record<
  string,
  Record<string, (r: Request, c: { params: Promise<Record<string, string>> }) => Promise<Response>>
>;
const routes = Object.entries(modules).map(([file, mod]) => {
  const template = file.replace('../../app/api/v1/', '').replace(/\/?route\.ts$/, '');
  const names = [...template.matchAll(/\[(\w+)\]/g)].map((m) => m[1]!);
  const re = new RegExp('^/' + template.replace(/\[\w+\]/g, '([^/]+)').replace(/\//g, '\\/') + '$');
  return { re, names, mod };
});
// static segments win over dynamic ones (e.g. /expenses/categorize vs /expenses/[expenseId])
routes.sort((a, b) => a.names.length - b.names.length);

/** A fetch that dispatches to the route handlers, exactly like Next would, so the client talks "HTTP" with no browser. */
const routedFetch: typeof fetch = async (input, init) => {
  const url = new URL(String(input), 'http://localhost');
  const path = url.pathname.replace(/^\/api\/v1/, '');
  for (const r of routes) {
    const m = r.re.exec(path);
    if (!m) continue;
    const method = (init?.method ?? 'GET').toUpperCase();
    const handler = r.mod[method];
    if (!handler) return new Response('{"code":"method_not_allowed"}', { status: 405 });
    const params = Object.fromEntries(r.names.map((n, i) => [n, decodeURIComponent(m[i + 1]!)]));
    return handler(new Request(url, init), { params: Promise.resolve(params) });
  }
  return new Response('{"code":"not_found"}', { status: 404 });
};

let alice: TestUser;
let api: ReturnType<typeof createEndpoints>;
const today = new Date().toISOString().slice(0, 10);
const year = today.slice(0, 4);
/** Every response the app relies on is parsed with its published schema, so the schema cannot drift from the server. */
function conforms<K extends keyof typeof responseSchemas>(op: K, value: unknown) {
  const r = responseSchemas[op].safeParse(value);
  expect(r.success, r.success ? '' : JSON.stringify(r.error.issues)).toBe(true);
}
const key = () => `jrn-${crypto.randomUUID()}`;
let corp = '';

beforeAll(async () => {
  alice = await createUser('journey');
  api = createEndpoints(
    createApiClient({
      baseUrl: 'http://localhost',
      getAccessToken: () => alice.token,
      fetch: routedFetch,
    }),
  );
}, 120_000);

describe('the core journey through the typed client only', () => {
  let clientId = '';
  let contractId = '';
  let bankId = '';
  let invoiceId = '';

  it('rejects a request without a token, then works with the bearer token', async () => {
    const anon = createEndpoints(
      createApiClient({
        baseUrl: 'http://localhost',
        getAccessToken: () => undefined,
        fetch: routedFetch,
      }),
    );
    await expect(anon.call('getMe', {})).rejects.toMatchObject({ status: 401 });
    const me = await api.call<'getMe', { userId?: string; id?: string }>('getMe', {});
    conforms('getMe', me);
  });

  it('creates a workspace, a corporation, a bank account, a client and a contract', async () => {
    const ws = await api.call<'postWorkspaces', { id: string }>('postWorkspaces', {
      body: { name: 'Journey' },
    });
    const c = await api.call<'postWorkspacesCorporations', { id: string }>(
      'postWorkspacesCorporations',
      {
        params: { workspaceId: ws.id },
        body: { legalName: 'Journey Corp', fiscalYearEndMonth: 12, fiscalYearEndDay: 31 },
      },
    );
    corp = c.id;
    const P = { corporationId: corp };
    bankId = (
      await api.call<'postBankAccounts', { id: string }>('postBankAccounts', {
        params: P,
        body: { name: 'Chequing', accountType: 'chequing' },
      })
    ).id;
    clientId = (
      await api.call<'postClients', { id: string }>('postClients', {
        params: P,
        body: { name: 'Acme Ltd', provinceForTax: 'ON' },
      })
    ).id;
    contractId = (
      await api.call<'postContracts', { id: string }>('postContracts', {
        params: P,
        body: {
          clientId,
          contractNumber: 'J-1',
          title: 'Platform',
          contractType: 'hourly',
          billingModel: 'time_hours',
          hourlyRate: '100.00',
        },
      })
    ).id;
    expect(contractId).toBeTruthy();
    // an invoice can charge GST/HST only on dates the corporation is registered
    await api.call('postGstRegistrations', {
      params: P,
      body: {
        registered: true,
        gstHstNumber: '123456789RT0001',
        filingFrequency: 'quarterly',
        effectiveFrom: `${year}-01-01`,
      },
    });
  });

  it('adds time; a retry with the same Idempotency-Key replays, a changed request under that key is refused', async () => {
    const P = { corporationId: corp };
    const body = { contractId, date: today, quantity: '2', unit: 'hours' as const, billable: true };
    const k = key();
    const first = await api.call<'postTimeEntries', { id: string }>('postTimeEntries', {
      params: P,
      body,
      idempotencyKey: k,
    });
    const again = await api.call<'postTimeEntries', { id: string }>('postTimeEntries', {
      params: P,
      body,
      idempotencyKey: k,
    });
    expect(again.id).toBe(first.id);
    await expect(
      api.call('postTimeEntries', {
        params: P,
        body: { ...body, quantity: '3' },
        idempotencyKey: k,
      }),
    ).rejects.toMatchObject({ status: 422, code: 'idempotency_key_reused' });
    const list = await api.call<'getTimeEntries', { items: unknown[] }>('getTimeEntries', {
      params: P,
    });
    conforms('getTimeEntries', list);
    conforms('postTimeEntries', first);
    expect(list.items).toHaveLength(1);
  });

  it('files an expense with a receipt: signed upload from the client, finalize, attach, post', async () => {
    const P = { corporationId: corp };
    const acct = await api.call<'postAccounts', { id: string }>('postAccounts', {
      params: P,
      body: { code: '6990', name: 'Supplies', accountType: 'expense' },
    });
    const cat = await api.call<'postExpenseCategories', { id: string }>('postExpenseCategories', {
      params: P,
      body: { name: 'Supplies', groupName: 'Office', ledgerAccountId: acct.id },
    });
    const exp = await api.call<'postExpenses', { id: string }>('postExpenses', {
      params: P,
      idempotencyKey: key(),
      body: {
        expenseDate: today,
        description: 'Printer paper',
        categoryId: cat.id,
        amountBeforeTax: '100.00',
        taxAmount: '13.00',
        taxCode: 'gst_hst',
        paidByType: 'bank_account',
        paidByBankAccountId: bankId,
      },
    });
    const doc = await api.call<
      'postDocuments',
      { id: string; upload: { path: string; token: string } }
    >('postDocuments', {
      params: P,
      body: {
        fileName: 'receipt.pdf',
        contentType: 'application/pdf',
        fileSize: 15,
        documentType: 'receipt',
        isSensitive: false,
      },
    });
    conforms('postExpenses', exp);
    conforms('postDocuments', doc);
    const up = await alice.client.storage
      .from('documents')
      .uploadToSignedUrl(
        doc.upload.path,
        doc.upload.token,
        new Blob([Buffer.from('%PDF-1.4\n%test\n')], { type: 'application/pdf' }),
        {
          contentType: 'application/pdf',
        },
      );
    expect(up.error).toBeNull();
    await api.call('postDocumentsFinalize', { params: { ...P, documentId: doc.id } });
    await api.call('postExpensesReceipts', {
      params: { ...P, expenseId: exp.id },
      body: { documentId: doc.id },
    });
    await api.call('postExpensesPost', { params: { ...P, expenseId: exp.id }, body: {} });
    const got = await api.call<'getExpensesById', { status: string; receiptCount?: number }>(
      'getExpensesById',
      {
        params: { ...P, expenseId: exp.id },
      },
    );
    expect(got.status).toBe('posted');
  });

  it('invoices the time, receives a payment and reads the dashboard', async () => {
    const P = { corporationId: corp };
    const inv = await api.call<'postInvoices', { id: string }>('postInvoices', {
      params: P,
      idempotencyKey: key(),
      body: {
        clientId,
        issueDate: today,
        lines: [
          { description: 'Consulting', quantity: '1', unitPrice: '1000.00', taxCode: 'gst_hst' },
        ],
      },
    });
    invoiceId = inv.id;
    await api.call('postInvoicesIssue', { params: { ...P, invoiceId }, body: {} });
    const issued = await api.call<'getInvoicesById', { status: string; total: string }>(
      'getInvoicesById',
      {
        params: { ...P, invoiceId },
      },
    );
    expect(issued.status).toBe('issued');
    await api.call('postPayments', {
      params: P,
      body: {
        clientId,
        bankAccountId: bankId,
        paymentDate: today,
        amount: issued.total,
        method: 'etransfer',
        clientRequestId: crypto.randomUUID(),
        allocations: [{ invoiceId, amount: issued.total }],
      },
    });
    const paid = await api.call<'getInvoicesById', { derivedStatus: string }>('getInvoicesById', {
      params: { ...P, invoiceId },
    });
    expect(paid.derivedStatus).toBe('paid');
    const dash = await api.call<'getReportsById', Record<string, unknown>>('getReportsById', {
      params: { ...P, report: 'dashboard' },
      query: { from: `${year}-01-01`, to: `${year}-12-31` } as never,
    });
    expect(dash).toBeDefined();
  });

  it('syncs incrementally: updatedSince returns only what changed, with a syncedAt for the next pass', async () => {
    const P = { corporationId: corp };
    const all = await api.call<
      'getInvoices',
      { items: { id: string }[]; total: number; syncedAt: string; nextOffset: number | null }
    >('getInvoices', { params: P, query: { limit: 1 } as never });
    conforms('getInvoices', all);
    expect(all.items).toHaveLength(1);
    expect(all.syncedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    const later = new Date(Date.now() + 60_000).toISOString();
    const none = await api.call<'getInvoices', { items: unknown[]; total: number }>('getInvoices', {
      params: P,
      query: { updatedSince: later } as never,
    });
    expect(none.items).toHaveLength(0);
    const since = await api.call<'getInvoices', { items: unknown[] }>('getInvoices', {
      params: P,
      query: { updatedSince: new Date(Date.now() - 3_600_000).toISOString() } as never,
    });
    expect(since.items.length).toBeGreaterThan(0);
  });

  it('tells a syncing client which rows were deleted (tombstones)', async () => {
    const P = { corporationId: corp };
    const before = new Date(Date.now() - 1000).toISOString();
    const t = await api.call<'postTimeEntries', { id: string }>('postTimeEntries', {
      params: P,
      idempotencyKey: key(),
      body: { contractId, date: today, quantity: '1', unit: 'hours' as const, billable: true },
    });
    await api.call('deleteTimeEntriesById', { params: { ...P, entryId: t.id } });
    const out = await api.call<
      'getSyncDeletions',
      { items: { table: string; id: string }[]; horizon: string; syncedAt: string }
    >('getSyncDeletions', { params: P, query: { since: before } as never });
    expect(out.items).toEqual(
      expect.arrayContaining([expect.objectContaining({ table: 'time_entries', id: t.id })]),
    );
    conforms('getSyncDeletions', out);
    expect(out.horizon).toMatch(/^\d{4}-/);
  });

  it('registers a device for push, never returns the token, and revokes it', async () => {
    const token = 'journey-device-token-' + crypto.randomUUID();
    const reg = await api.call<'postMeDevices', { id: string }>('postMeDevices', {
      body: { platform: 'ios', token, deviceName: 'Test phone', appVersion: '1.0.0' },
    });
    const again = await api.call<'postMeDevices', { id: string }>('postMeDevices', {
      body: { platform: 'ios', token, deviceName: 'Test phone', appVersion: '1.0.1' },
    });
    expect(again.id).toBe(reg.id);
    const list = await api.call<'getMeDevices', { items: Record<string, unknown>[] }>(
      'getMeDevices',
      {},
    );
    conforms('getMeDevices', list);
    expect(list.items).toHaveLength(1);
    expect(JSON.stringify(list)).not.toContain(token);
    await api.call('deleteMeDevicesById', { params: { deviceId: reg.id } });
    expect(
      (await api.call<'getMeDevices', { items: unknown[] }>('getMeDevices', {})).items,
    ).toHaveLength(0);
  });
});
