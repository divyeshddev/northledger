// @vitest-environment node
// Phase 4 financial API against the real local stack: one vertical flow (time -> invoice -> issue -> PDF -> payments -> credit note
// -> expense paid personally -> shareholder-loan statement) through the real route handlers, plus roles, validation and tenants.
import { beforeAll, describe, expect, it } from 'vitest';
import { call, createUser, type CallOptions, type TestUser } from '@/test/api-harness';
import type { RouteHandler } from '@/server/api/guards';
import { POST as createWorkspace } from '@/app/api/v1/workspaces/route';
import { POST as createCorporation } from '@/app/api/v1/workspaces/[workspaceId]/corporations/route';
import { POST as invite } from '@/app/api/v1/workspaces/[workspaceId]/invitations/route';
import { POST as acceptInvitation } from '@/app/api/v1/invitations/accept/route';
import { POST as createClient } from '@/app/api/v1/corporations/[corporationId]/clients/route';
import { POST as createContract } from '@/app/api/v1/corporations/[corporationId]/contracts/route';
import { POST as createTime } from '@/app/api/v1/corporations/[corporationId]/time-entries/route';
import { POST as createBank } from '@/app/api/v1/corporations/[corporationId]/bank-accounts/route';
import { POST as createShareholder } from '@/app/api/v1/corporations/[corporationId]/shareholders/route';
import { POST as setGstReg } from '@/app/api/v1/corporations/[corporationId]/gst-registrations/route';
import {
  GET as listInvoices,
  POST as createInvoice,
} from '@/app/api/v1/corporations/[corporationId]/invoices/route';
import {
  GET as getInvoice,
  PUT as putInvoice,
  DELETE as deleteInvoice,
} from '@/app/api/v1/corporations/[corporationId]/invoices/[invoiceId]/route';
import { POST as addTime } from '@/app/api/v1/corporations/[corporationId]/invoices/[invoiceId]/unbilled-time/route';
import { POST as issueInvoice } from '@/app/api/v1/corporations/[corporationId]/invoices/[invoiceId]/issue/route';
import { POST as sendInvoice } from '@/app/api/v1/corporations/[corporationId]/invoices/[invoiceId]/send/route';
import { POST as voidInvoice } from '@/app/api/v1/corporations/[corporationId]/invoices/[invoiceId]/void/route';
import { GET as invoicePdf } from '@/app/api/v1/corporations/[corporationId]/invoices/[invoiceId]/pdf/route';
import { POST as duplicateInvoice } from '@/app/api/v1/corporations/[corporationId]/invoices/[invoiceId]/duplicate/route';
import {
  GET as listPayments,
  POST as createPayment,
} from '@/app/api/v1/corporations/[corporationId]/payments/route';
import {
  GET as listCreditNotes,
  POST as createCreditNote,
} from '@/app/api/v1/corporations/[corporationId]/credit-notes/route';
import { POST as issueCreditNote } from '@/app/api/v1/corporations/[corporationId]/credit-notes/[creditNoteId]/issue/route';
import {
  GET as listExpenses,
  POST as createExpense,
} from '@/app/api/v1/corporations/[corporationId]/expenses/route';
import {
  GET as getExpense,
  DELETE as deleteExpense,
} from '@/app/api/v1/corporations/[corporationId]/expenses/[expenseId]/route';
import { POST as postExpense } from '@/app/api/v1/corporations/[corporationId]/expenses/[expenseId]/post/route';
import { POST as voidExpense } from '@/app/api/v1/corporations/[corporationId]/expenses/[expenseId]/void/route';
import { POST as reviewExpense } from '@/app/api/v1/corporations/[corporationId]/expenses/[expenseId]/review/route';
import { POST as payExpense } from '@/app/api/v1/corporations/[corporationId]/expenses/[expenseId]/pay/route';
import {
  GET as listCategories,
  POST as createCategory,
} from '@/app/api/v1/corporations/[corporationId]/expense-categories/route';
import {
  GET as listAccounts,
  POST as createAccount,
} from '@/app/api/v1/corporations/[corporationId]/accounts/route';
import {
  GET as loanStatement,
  POST as loanAction,
} from '@/app/api/v1/corporations/[corporationId]/shareholder-loan/route';
import { POST as createTransfer } from '@/app/api/v1/corporations/[corporationId]/bank-transfers/route';
import { POST as createOtherIncome } from '@/app/api/v1/corporations/[corporationId]/other-income/route';
import { POST as postAdjustment } from '@/app/api/v1/corporations/[corporationId]/adjustments/route';
import { GET as taxRates } from '@/app/api/v1/corporations/[corporationId]/tax-rates/route';
import { PUT as putNumbering } from '@/app/api/v1/corporations/[corporationId]/numbering/route';

import { POST as allocate } from '@/app/api/v1/corporations/[corporationId]/payments/[paymentId]/allocations/route';
import { PUT as putExpense } from '@/app/api/v1/corporations/[corporationId]/expenses/[expenseId]/route';
import { POST as attachReceipt } from '@/app/api/v1/corporations/[corporationId]/expenses/[expenseId]/receipts/route';
import { GET as getCreditNote } from '@/app/api/v1/corporations/[corporationId]/credit-notes/[creditNoteId]/route';
import { POST as applyCredit } from '@/app/api/v1/corporations/[corporationId]/credit-notes/[creditNoteId]/apply/route';
import { PUT as putCategory } from '@/app/api/v1/corporations/[corporationId]/expense-categories/[categoryId]/route';
import { PUT as putAccount } from '@/app/api/v1/corporations/[corporationId]/accounts/[accountId]/route';
import { POST as postOpening } from '@/app/api/v1/corporations/[corporationId]/opening-balances/post/route';
import { PUT as putOpeningDraft } from '@/app/api/v1/corporations/[corporationId]/opening-balances/route';

import {
  GET as listVehicles,
  POST as createVehicle,
} from '@/app/api/v1/corporations/[corporationId]/vehicles/route';
import {
  GET as listTrips,
  POST as createTrip,
} from '@/app/api/v1/corporations/[corporationId]/mileage/route';
import { DELETE as deleteTrip } from '@/app/api/v1/corporations/[corporationId]/mileage/[logId]/route';
import { POST as reimburse } from '@/app/api/v1/corporations/[corporationId]/mileage/reimburse/route';
import { POST as bulkCategorize } from '@/app/api/v1/corporations/[corporationId]/expenses/categorize/route';
import { POST as recurringDrafts } from '@/app/api/v1/corporations/[corporationId]/invoices/recurring/route';
import { POST as voidPayment } from '@/app/api/v1/corporations/[corporationId]/payments/[paymentId]/void/route';
import { POST as writeOff } from '@/app/api/v1/corporations/[corporationId]/invoices/[invoiceId]/write-off/route';
import { GET as listWriteOffs } from '@/app/api/v1/corporations/[corporationId]/write-offs/route';
import { POST as reviewWriteOff } from '@/app/api/v1/corporations/[corporationId]/write-offs/[writeOffId]/review/route';
import {
  GET as listRefunds,
  POST as createRefund,
} from '@/app/api/v1/corporations/[corporationId]/refunds/route';

let alice: TestUser, bob: TestUser, bookkeeper: TestUser, viewer: TestUser, accountant: TestUser;
let wsA: string, corpA: string, corpB: string;
const C = () => ({ corporationId: corpA });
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
const today = new Date().toISOString().slice(0, 10);
const month = today.slice(0, 7);

async function setup() {
  [alice, bob, bookkeeper, viewer, accountant] = (await Promise.all(
    ['alice', 'bob', 'bookkeeper', 'viewer', 'accountant'].map(createUser),
  )) as [TestUser, TestUser, TestUser, TestUser, TestUser];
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
  [wsA, corpA] = await mk(alice, 'Phase4 A');
  [, corpB] = await mk(bob, 'Phase4 B');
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
beforeAll(setup, 180_000);

let clientId: string,
  bankId: string,
  bank2Id: string,
  holderId: string,
  contractId: string,
  invoiceId: string,
  categoryId: string,
  mealId: string;

describe('setup and tax context', () => {
  it('registers for GST/HST, creates a client in Ontario, accounts, a shareholder and a contract with time', async () => {
    expect(
      (
        await as(alice, setGstReg, C(), {
          body: {
            registered: true,
            gstHstNumber: '123456789RT0001',
            filingFrequency: 'quarterly',
            effectiveFrom: '2026-01-01',
          },
        })
      ).status,
    ).toBe(201);
    clientId = (
      await as(bookkeeper, createClient, C(), { body: { name: 'Acme Ltd', provinceForTax: 'ON' } })
    ).json.id;
    bankId = (
      await as(alice, createBank, C(), { body: { name: 'Chequing', accountType: 'chequing' } })
    ).json.id;
    bank2Id = (
      await as(alice, createBank, C(), { body: { name: 'Savings', accountType: 'savings' } })
    ).json.id;
    holderId = (await as(alice, createShareholder, C(), { body: { name: 'Owner One' } })).json.id;
    contractId = (
      await as(alice, createContract, C(), {
        body: {
          clientId,
          contractNumber: 'C-1',
          title: 'Platform',
          contractType: 'hourly',
          billingModel: 'time_hours',
          hourlyRate: '100.00',
        },
      })
    ).json.id;
    for (const d of [`${month}-02`, `${month}-03`]) {
      expect(
        (
          await as(bookkeeper, createTime, C(), {
            body: { contractId, date: d, quantity: '8', unit: 'hours' },
          })
        ).status,
      ).toBe(201);
    }
  });

  it('the rate lookup names its source and says it is an estimate', async () => {
    const r = await call(taxRates, 'GET', `/?province=ON&date=${today}`, {
      token: viewer.token,
      params: C(),
    });
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ registered: true, rate: '13' });
    expect(r.json.source.verificationStatus).toBe('model_extracted');
    expect(r.json.estimateNotice).toMatch(/estimate/i);
  });
});

describe('invoice: draft, unbilled time, issue, PDF', () => {
  it('a draft computes the totals on the server (a client-supplied total is a 400)', async () => {
    const body = {
      clientId,
      issueDate: today,
      lines: [{ description: 'Workshop', quantity: '2', unitPrice: '75.00', taxCode: 'gst_hst' }],
    };
    expect((await as(viewer, createInvoice, C(), { body })).status).toBe(403);
    expect(
      (await as(bookkeeper, createInvoice, C(), { body: { ...body, total: '1.00' } })).status,
    ).toBe(400);
    const r = await as(bookkeeper, createInvoice, C(), { body });
    expect(r.status).toBe(201);
    invoiceId = r.json.id;
    const g = await as(viewer, getInvoice, { ...C(), invoiceId });
    expect(g.json).toMatchObject({
      status: 'draft',
      subtotal: '150.00',
      taxTotal: '19.50',
      total: '169.50',
      invoiceNumber: null,
    });
  });

  it("adds the client's unbilled time; the entries cannot be billed twice", async () => {
    const r = await as(bookkeeper, addTime, { ...C(), invoiceId }, { body: {} });
    expect(r.status).toBe(200);
    expect(r.json.addedEntries).toBe(2);
    const g = await as(viewer, getInvoice, { ...C(), invoiceId });
    expect(g.json.total).toBe('1977.50'); // (150 + 1600) x 1.13
    expect(g.json.timeEntries).toHaveLength(2);
    const again = await as(bookkeeper, addTime, { ...C(), invoiceId }, { body: {} });
    expect(again.status).toBe(400); // nothing left unbilled
  });

  it('issues with a gapless number, freezes, renders a PDF from the snapshot, and can be marked sent and duplicated', async () => {
    expect((await as(viewer, issueInvoice, { ...C(), invoiceId }, { body: {} })).status).toBe(403);
    expect((await as(bookkeeper, issueInvoice, { ...C(), invoiceId }, { body: {} })).status).toBe(
      200,
    );
    const g = await as(viewer, getInvoice, { ...C(), invoiceId });
    expect(g.json).toMatchObject({
      status: 'issued',
      invoiceNumber: expect.stringMatching(/^INV-\d{4}$/),
      balance: '1977.50',
      derivedStatus: 'unpaid',
    });
    expect(
      (
        await as(
          bookkeeper,
          putInvoice,
          { ...C(), invoiceId },
          { body: { clientId, issueDate: today, lines: [] } },
        )
      ).status,
    ).toBe(403);
    expect((await as(bookkeeper, deleteInvoice, { ...C(), invoiceId })).status).toBe(403);
    expect((await as(bookkeeper, sendInvoice, { ...C(), invoiceId })).status).toBe(200);
    const pdf = await as(viewer, invoicePdf, { ...C(), invoiceId });
    expect(pdf.status).toBe(200);
    const dup = await as(bookkeeper, duplicateInvoice, { ...C(), invoiceId });
    expect(dup.status).toBe(201);
    expect((await as(bookkeeper, deleteInvoice, { ...C(), invoiceId: dup.json.id })).status).toBe(
      200,
    );
  });
});

describe('payments, credit note, void', () => {
  it('a partial payment, then a payment with an overpayment held as unapplied', async () => {
    const p1 = await as(bookkeeper, createPayment, C(), {
      body: {
        clientId,
        bankAccountId: bankId,
        paymentDate: today,
        amount: '500.00',
        method: 'etransfer',
        clientRequestId: uuid(),
        allocations: [{ invoiceId, amount: '500.00' }],
      },
    });
    expect(p1.status).toBe(201);
    let g = await as(viewer, getInvoice, { ...C(), invoiceId });
    expect(g.json).toMatchObject({ balance: '1477.50', derivedStatus: 'partially_paid' });
    const rid = uuid();
    const p2 = await as(bookkeeper, createPayment, C(), {
      body: {
        clientId,
        bankAccountId: bankId,
        paymentDate: today,
        amount: '1500.00',
        method: 'cheque',
        clientRequestId: rid,
        allocations: [{ invoiceId, amount: '1477.50' }],
      },
    });
    expect(p2.status).toBe(201);
    expect(
      (
        await as(bookkeeper, createPayment, C(), {
          body: {
            clientId,
            bankAccountId: bankId,
            paymentDate: today,
            amount: '1500.00',
            method: 'cheque',
            clientRequestId: rid,
            allocations: [],
          },
        })
      ).json.id,
    ).toBe(p2.json.id); // idempotent
    g = await as(viewer, getInvoice, { ...C(), invoiceId });
    expect(g.json.derivedStatus).toBe('paid');
    const list = await as(viewer, listPayments, C());
    expect(list.json.items.find((p: { id: string }) => p.id === p2.json.id).unapplied).toBe(
      '22.50',
    );
    expect(
      (
        await as(bookkeeper, createPayment, C(), {
          body: {
            clientId,
            bankAccountId: bankId,
            paymentDate: today,
            amount: '10.00',
            method: 'cash',
            clientRequestId: uuid(),
            allocations: [{ invoiceId, amount: '10.00' }],
          },
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await as(viewer, createPayment, C(), {
          body: {
            clientId,
            bankAccountId: bankId,
            paymentDate: today,
            amount: '1.00',
            method: 'cash',
            clientRequestId: uuid(),
          },
        })
      ).status,
    ).toBe(403);
  });

  it('a credit note against a paid invoice is held as a customer credit; void is refused with money against the invoice', async () => {
    expect(
      (
        await as(bookkeeper, createCreditNote, C(), {
          body: {
            invoiceId,
            issueDate: today,
            reason: 'x',
            lines: [{ description: 'c', quantity: '1', unitPrice: '10.00', taxCode: 'gst_hst' }],
          },
        })
      ).status,
    ).toBe(403);
    const cn = await as(accountant, createCreditNote, C(), {
      body: {
        invoiceId,
        issueDate: today,
        reason: 'Scope reduced',
        lines: [{ description: 'Credit', quantity: '1', unitPrice: '100.00', taxCode: 'gst_hst' }],
      },
    });
    expect(cn.status).toBe(201);
    expect(
      (await as(accountant, issueCreditNote, { ...C(), creditNoteId: cn.json.id }, { body: {} }))
        .status,
    ).toBe(200);
    expect((await as(viewer, listCreditNotes, C())).json.items[0]).toMatchObject({
      status: 'issued',
      total: '113.00',
    });
    expect(
      (
        await as(
          accountant,
          voidInvoice,
          { ...C(), invoiceId },
          { body: { voidDate: today, reason: 'Trying to void' } },
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await as(
          bookkeeper,
          voidInvoice,
          { ...C(), invoiceId },
          { body: { voidDate: today, reason: 'Trying to void' } },
        )
      ).status,
    ).toBe(403);
  });
});

describe('expenses, shareholder loan, accounts', () => {
  it('lists the default categories and lets a user add a category on a new expense account', async () => {
    const cats = await as(viewer, listCategories, C());
    expect(cats.json.items.length).toBeGreaterThanOrEqual(40);
    categoryId = cats.json.items.find((c: { name: string }) => c.name === 'Office supplies').id;
    mealId = cats.json.items.find((c: { name: string }) => c.name === 'Business meals').id;
    expect(
      (
        await as(bookkeeper, createAccount, C(), {
          body: { code: '6990', name: 'X', accountType: 'expense' },
        })
      ).status,
    ).toBe(403);
    const a = await as(alice, createAccount, C(), {
      body: { code: '6990', name: 'Team gifts', accountType: 'expense' },
    });
    expect(a.status).toBe(201);
    expect(
      (
        await as(alice, createAccount, C(), {
          body: { code: '6990', name: 'Dup', accountType: 'expense' },
        })
      ).status,
    ).toBe(409);
    expect(
      (await as(accountant, listAccounts, C())).json.items.some(
        (x: { code: string }) => x.code === '6990',
      ),
    ).toBe(true);
    expect((await as(viewer, listAccounts, C())).status).toBe(403);
    const c = await as(bookkeeper, createCategory, C(), {
      body: { name: 'Gifts', groupName: 'Other', ledgerAccountId: a.json.id },
    });
    expect(c.status).toBe(201);
  });

  it('an expense paid personally by the shareholder is split server-side and lands in the shareholder loan statement', async () => {
    const body = {
      expenseDate: today,
      description: 'Printer paper',
      categoryId,
      amountBeforeTax: '100.00',
      taxAmount: '13.00',
      taxCode: 'gst_hst',
      businessUsePercentage: '50',
      paidByType: 'shareholder',
      paidByShareholderId: holderId,
    };
    expect((await as(viewer, createExpense, C(), { body })).status).toBe(403);
    expect(
      (await as(bookkeeper, createExpense, C(), { body: { ...body, itcAmount: '13.00' } })).status,
    ).toBe(400);
    const r = await as(bookkeeper, createExpense, C(), { body });
    expect(r.status).toBe(201);
    const id = r.json.id;
    expect(
      (await as(bookkeeper, postExpense, { ...C(), expenseId: id }, { body: {} })).status,
    ).toBe(200);
    const g = await as(viewer, getExpense, { ...C(), expenseId: id });
    expect(g.json).toMatchObject({
      status: 'posted',
      expenseAmount: '50.00',
      itcAmount: '6.50',
      personalAmount: '56.50',
      totalAmount: '113.00',
    });
    const st = await as(accountant, loanStatement, C(), {});
    expect(st.status).toBe(400); // shareholderId is required
    const stmt = await call(loanStatement, 'GET', `/?shareholderId=${holderId}`, {
      token: accountant.token,
      params: C(),
    });
    expect(stmt.json.closingBalance).toBe('56.50');
    expect(stmt.json.shareholderOwesCorporation).toBe(false);
    expect(
      (
        await call(loanStatement, 'GET', `/?shareholderId=${holderId}`, {
          token: viewer.token,
          params: C(),
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await as(
          bookkeeper,
          voidExpense,
          { ...C(), expenseId: id },
          { body: { voidDate: today, reason: 'Entered by mistake' } },
        )
      ).status,
    ).toBe(200);
  });

  it('meals are limited and flagged; an unpaid bill is paid in parts; the owner draws money out and the statement warns', async () => {
    const meal = await as(bookkeeper, createExpense, C(), {
      body: {
        expenseDate: today,
        description: 'Team lunch',
        categoryId: mealId,
        amountBeforeTax: '100.00',
        taxAmount: '13.00',
        taxCode: 'gst_hst',
        itcEligiblePercentage: '100',
        paidByType: 'bank_account',
        paidByBankAccountId: bankId,
      },
    });
    expect(meal.status).toBe(201);
    expect(
      (await as(bookkeeper, postExpense, { ...C(), expenseId: meal.json.id }, { body: {} })).status,
    ).toBe(200);
    const mg = await as(viewer, getExpense, { ...C(), expenseId: meal.json.id });
    expect(mg.json).toMatchObject({
      itcAmount: '6.50',
      expenseAmount: '106.50',
      reviewStatus: 'review_required',
    });
    expect(
      (
        await as(
          bookkeeper,
          reviewExpense,
          { ...C(), expenseId: meal.json.id },
          { body: { reviewStatus: 'reviewed' } },
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await as(
          accountant,
          reviewExpense,
          { ...C(), expenseId: meal.json.id },
          { body: { reviewStatus: 'reviewed' } },
        )
      ).status,
    ).toBe(200);
    const bill = await as(bookkeeper, createExpense, C(), {
      body: {
        expenseDate: today,
        description: 'Hosting bill',
        categoryId,
        amountBeforeTax: '200.00',
        taxAmount: '26.00',
        taxCode: 'gst_hst',
        paidByType: 'unpaid',
      },
    });
    await as(bookkeeper, postExpense, { ...C(), expenseId: bill.json.id }, { body: {} });
    expect(
      (
        await as(
          bookkeeper,
          payExpense,
          { ...C(), expenseId: bill.json.id },
          {
            body: {
              bankAccountId: bankId,
              paymentDate: today,
              amount: '100.00',
              clientRequestId: uuid(),
            },
          },
        )
      ).status,
    ).toBe(201);
    expect(
      (
        await as(
          bookkeeper,
          payExpense,
          { ...C(), expenseId: bill.json.id },
          {
            body: {
              bankAccountId: bankId,
              paymentDate: today,
              amount: '500.00',
              clientRequestId: uuid(),
            },
          },
        )
      ).status,
    ).toBe(400);
    expect(
      (await as(viewer, getExpense, { ...C(), expenseId: bill.json.id })).json.unpaidBalance,
    ).toBe('126.00');
    expect(
      (
        await as(bookkeeper, loanAction, C(), {
          body: {
            shareholderId: holderId,
            action: 'personal_spend',
            transactionDate: today,
            bankAccountId: bankId,
            amount: '1000.00',
            clientRequestId: uuid(),
          },
        })
      ).status,
    ).toBe(201);
    const stmt = await call(loanStatement, 'GET', `/?shareholderId=${holderId}`, {
      token: accountant.token,
      params: C(),
    });
    expect(stmt.json.shareholderOwesCorporation).toBe(true);
    expect(stmt.json.advisory).toMatch(/accountant/);
  });

  it('transfers, other income, adjustments and numbering; the control accounts are protected', async () => {
    expect(
      (
        await as(bookkeeper, createTransfer, C(), {
          body: {
            transferDate: today,
            fromAccountId: bankId,
            toAccountId: bank2Id,
            amount: '50.00',
            clientRequestId: uuid(),
          },
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await as(alice, createTransfer, C(), {
          body: {
            transferDate: today,
            fromAccountId: bankId,
            toAccountId: bank2Id,
            amount: '50.00',
            clientRequestId: uuid(),
          },
        })
      ).status,
    ).toBe(201);
    expect(
      (
        await as(alice, createTransfer, C(), {
          body: {
            transferDate: today,
            fromAccountId: bankId,
            toAccountId: bankId,
            amount: '50.00',
            clientRequestId: uuid(),
          },
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await as(bookkeeper, createOtherIncome, C(), {
          body: {
            receivedDate: today,
            bankAccountId: bank2Id,
            description: 'Refund',
            amount: '20.00',
            clientRequestId: uuid(),
          },
        })
      ).status,
    ).toBe(201);
    const accts = (await as(accountant, listAccounts, C())).json.items as {
      id: string;
      systemKey: string | null;
      code: string;
    }[];
    const ar = accts.find((a) => a.systemKey === 'ar')!;
    const rev = accts.find((a) => a.systemKey === 'revenue_services')!;
    const sup = accts.find((a) => a.code === '6220')!;
    const adj = (lines: unknown) => ({
      requestId: uuid(),
      entryDate: today,
      description: 'Reclassify office costs',
      lines,
    });
    expect((await as(bookkeeper, postAdjustment, C(), { body: adj([]) })).status).toBe(403);
    expect(
      (
        await as(accountant, postAdjustment, C(), {
          body: adj([
            { accountId: ar.id, debit: '5.00' },
            { accountId: rev.id, credit: '5.00' },
          ]),
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await as(accountant, postAdjustment, C(), {
          body: adj([
            { accountId: sup.id, debit: '5.00' },
            { accountId: rev.id, credit: '5.00' },
          ]),
        })
      ).status,
    ).toBe(201);
    expect(
      (
        await as(alice, putNumbering, C(), {
          body: { kind: 'invoice', prefix: 'NL-', padding: 5, includeYear: true },
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await as(bookkeeper, putNumbering, C(), {
          body: { kind: 'invoice', prefix: 'X', padding: 4, includeYear: false },
        })
      ).status,
    ).toBe(403);
  });
});

describe('the handlers not exercised above, and a corporation that is not registered', () => {
  it('allocation of an unapplied receipt, credit-note application and credit note by id', async () => {
    const mk = async (desc: string) => {
      const r = await as(bookkeeper, createInvoice, C(), {
        body: {
          clientId,
          issueDate: today,
          lines: [{ description: desc, quantity: '1', unitPrice: '100.00', taxCode: 'gst_hst' }],
        },
      });
      await as(bookkeeper, issueInvoice, { ...C(), invoiceId: r.json.id }, { body: {} });
      return r.json.id as string;
    };
    const inv = await mk('For allocation');
    const pay = await as(bookkeeper, createPayment, C(), {
      body: {
        clientId,
        bankAccountId: bankId,
        paymentDate: today,
        amount: '60.00',
        method: 'cash',
        clientRequestId: uuid(),
        allocations: [],
      },
    });
    expect(pay.status).toBe(201);
    const rid = uuid();
    const a = await as(
      bookkeeper,
      allocate,
      { ...C(), paymentId: pay.json.id },
      { body: { invoiceId: inv, amount: '60.00', allocatedOn: today, clientRequestId: rid } },
    );
    expect(a.status).toBe(201);
    expect(
      (
        await as(
          bookkeeper,
          allocate,
          { ...C(), paymentId: pay.json.id },
          { body: { invoiceId: inv, amount: '60.00', allocatedOn: today, clientRequestId: rid } },
        )
      ).json.id,
    ).toBe(a.json.id);
    expect(
      (
        await as(
          bookkeeper,
          allocate,
          { ...C(), paymentId: pay.json.id },
          { body: { invoiceId: inv, amount: '1.00', allocatedOn: today, clientRequestId: uuid() } },
        )
      ).status,
    ).toBe(400);
    expect((await as(viewer, getInvoice, { ...C(), invoiceId: inv })).json).toMatchObject({
      balance: '53.00',
    });
    const paid = await mk('Paid then credited');
    await as(bookkeeper, createPayment, C(), {
      body: {
        clientId,
        bankAccountId: bankId,
        paymentDate: today,
        amount: '113.00',
        method: 'cash',
        clientRequestId: uuid(),
        allocations: [{ invoiceId: paid, amount: '113.00' }],
      },
    });
    const cn = await as(accountant, createCreditNote, C(), {
      body: {
        invoiceId: paid,
        issueDate: today,
        reason: 'Goodwill',
        lines: [{ description: 'Credit', quantity: '1', unitPrice: '40.00', taxCode: 'gst_hst' }],
      },
    });
    await as(accountant, issueCreditNote, { ...C(), creditNoteId: cn.json.id }, { body: {} });
    const got = await as(viewer, getCreditNote, { ...C(), creditNoteId: cn.json.id });
    expect(got.json).toMatchObject({ status: 'issued', total: '45.20' });
    expect(
      (
        await as(
          accountant,
          applyCredit,
          { ...C(), creditNoteId: cn.json.id },
          {
            body: { invoiceId: inv, amount: '45.20', allocatedOn: today, clientRequestId: uuid() },
          },
        )
      ).status,
    ).toBe(201);
    expect((await as(viewer, getInvoice, { ...C(), invoiceId: inv })).json).toMatchObject({
      balance: '7.80',
    });
    expect(
      (
        await as(
          bookkeeper,
          applyCredit,
          { ...C(), creditNoteId: cn.json.id },
          { body: { invoiceId: inv, amount: '1.00', allocatedOn: today, clientRequestId: uuid() } },
        )
      ).status,
    ).toBe(403);
  });

  it('expense edit and delete of a draft, a receipt link, category and account edits', async () => {
    const e = await as(bookkeeper, createExpense, C(), {
      body: {
        expenseDate: today,
        description: 'Draft to edit',
        categoryId,
        amountBeforeTax: '10.00',
        paidByType: 'bank_account',
        paidByBankAccountId: bankId,
      },
    });
    expect(e.status).toBe(201);
    expect(
      (
        await as(
          bookkeeper,
          putExpense,
          { ...C(), expenseId: e.json.id },
          {
            body: {
              expenseDate: today,
              description: 'Edited',
              categoryId,
              amountBeforeTax: '12.00',
              paidByType: 'bank_account',
              paidByBankAccountId: bankId,
            },
          },
        )
      ).status,
    ).toBe(200);
    expect((await as(viewer, getExpense, { ...C(), expenseId: e.json.id })).json).toMatchObject({
      description: 'Edited',
      totalAmount: '12.00',
    });
    expect(
      (
        await as(
          viewer,
          putExpense,
          { ...C(), expenseId: e.json.id },
          {
            body: {
              expenseDate: today,
              description: 'x',
              categoryId,
              amountBeforeTax: '1.00',
              paidByType: 'unpaid',
            },
          },
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await as(
          bookkeeper,
          attachReceipt,
          { ...C(), expenseId: e.json.id },
          { body: { documentId: uuid() } },
        )
      ).status,
    ).toBe(404);
    expect((await as(bookkeeper, deleteExpense, { ...C(), expenseId: e.json.id })).status).toBe(
      200,
    );
    expect((await as(viewer, getExpense, { ...C(), expenseId: e.json.id })).status).toBe(404);
    const cats = (await as(viewer, listCategories, C())).json.items as {
      id: string;
      name: string;
      groupName: string;
      ledgerAccountId: string;
    }[];
    const gifts = cats.find((c) => c.name === 'Gifts')!;
    expect(
      (
        await as(
          bookkeeper,
          putCategory,
          { ...C(), categoryId: gifts.id },
          {
            body: {
              name: 'Gifts and flowers',
              groupName: 'Other',
              ledgerAccountId: gifts.ledgerAccountId,
            },
          },
        )
      ).status,
    ).toBe(200);
    const accts = (await as(accountant, listAccounts, C())).json.items as {
      id: string;
      code: string;
      isSystem: boolean;
    }[];
    const ar = accts.find((a) => a.code === '1100')!;
    expect(
      (
        await as(
          alice,
          putAccount,
          { ...C(), accountId: ar.id },
          { body: { name: 'Receivables', isActive: false } },
        )
      ).status,
    ).toBe(400); // a system account cannot be deactivated
    expect(
      (
        await as(
          alice,
          putAccount,
          { ...C(), accountId: ar.id },
          { body: { name: 'Trade receivables', isActive: true } },
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await as(
          bookkeeper,
          putAccount,
          { ...C(), accountId: ar.id },
          { body: { name: 'x', isActive: true } },
        )
      ).status,
    ).toBe(403);
    const gift = accts.find((a) => a.code === '6990')!;
    expect(
      (
        await as(
          alice,
          putAccount,
          { ...C(), accountId: gift.id },
          { body: { name: 'Team gifts', isActive: false } },
        )
      ).status,
    ).toBe(400); // still used by the Gifts category
  });

  it('opening balances: save the draft, post it once; Bookkeeper cannot post', async () => {
    const saved = await as(alice, putOpeningDraft, C(), {
      body: {
        asOfDate: `${today.slice(0, 4)}-01-01`,
        deferredToAccountant: false,
        lines: [{ lineType: 'bank_balance', amount: '1000.00', bankAccountId: bankId }],
      },
    });
    expect(saved.status).toBe(200);
    const setId = saved.json.id ?? saved.json.setId;
    expect(typeof setId).toBe('string');
    expect((await as(bookkeeper, postOpening, C(), { body: { setId } })).status).toBe(403);
    const p = await as(accountant, postOpening, C(), { body: { setId } });
    expect(p.status).toBe(200);
    expect((await as(accountant, postOpening, C(), { body: { setId } })).json.entryId).toBe(
      p.json.entryId,
    );
  });

  it('a corporation that is not registered for GST/HST: no tax on documents, no input tax credit', async () => {
    const B = { corporationId: corpB };
    const cl = (
      await as(bob, createClient, B, { body: { name: 'B Client', provinceForTax: 'ON' } })
    ).json.id;
    const bank = (
      await as(bob, createBank, B, { body: { name: 'B bank', accountType: 'chequing' } })
    ).json.id;
    const k = (
      await as(bob, createContract, B, {
        body: {
          clientId: cl,
          contractNumber: 'B-1',
          title: 'B',
          contractType: 'hourly',
          billingModel: 'time_hours',
          hourlyRate: '50.00',
        },
      })
    ).json.id;
    await as(bob, createTime, B, {
      body: { contractId: k, date: today, quantity: '2', unit: 'hours' },
    });
    expect(
      (
        await as(bob, createInvoice, B, {
          body: {
            clientId: cl,
            issueDate: today,
            lines: [{ description: 'x', quantity: '1', unitPrice: '10.00', taxCode: 'gst_hst' }],
          },
        })
      ).status,
    ).toBe(400);
    const d = await as(bob, createInvoice, B, {
      body: { clientId: cl, issueDate: today, lines: [] },
    });
    const at = await as(bob, addTime, { ...B, invoiceId: d.json.id }, { body: {} });
    expect(at.status, JSON.stringify(at.json)).toBe(200);
    expect((await as(bob, getInvoice, { ...B, invoiceId: d.json.id })).json).toMatchObject({
      subtotal: '100.00',
      taxTotal: '0.00',
      total: '100.00',
    });
    expect((await as(bob, issueInvoice, { ...B, invoiceId: d.json.id }, { body: {} })).status).toBe(
      200,
    );
    const cat = (
      (await as(bob, listCategories, B)).json.items as { id: string; name: string }[]
    ).find((c) => c.name === 'Office supplies')!.id;
    const e = await as(bob, createExpense, B, {
      body: {
        expenseDate: today,
        description: 'Receipt with tax',
        categoryId: cat,
        amountBeforeTax: '100.00',
        taxAmount: '13.00',
        taxCode: 'gst_hst',
        paidByType: 'bank_account',
        paidByBankAccountId: bank,
      },
    });
    expect((await as(bob, postExpense, { ...B, expenseId: e.json.id }, { body: {} })).status).toBe(
      200,
    );
    expect((await as(bob, getExpense, { ...B, expenseId: e.json.id })).json).toMatchObject({
      itcAmount: '0.00',
      expenseAmount: '113.00',
    });
  });
});

describe('vehicles, mileage and recurring drafts', () => {
  it('vehicle, trips with odometer validation, per-km allowance credited to the shareholder loan, warning with actual expenses', async () => {
    expect(
      (await as(viewer, createVehicle, C(), { body: { name: 'X', ownership: 'other' } })).status,
    ).toBe(403);
    expect(
      (
        await as(bookkeeper, createVehicle, C(), {
          body: { name: 'NoOwner', ownership: 'personal' },
        })
      ).status,
    ).toBe(400);
    const v = await as(bookkeeper, createVehicle, C(), {
      body: { name: 'Civic', make: 'Honda', ownership: 'personal', ownerShareholderId: holderId },
    });
    expect(v.status).toBe(201);
    const trip = (d: string, a: string, b: string, biz: string) => ({
      vehicleId: v.json.id,
      logDate: d,
      odometerStart: a,
      odometerEnd: b,
      businessKm: biz,
      purpose: 'Client',
    });
    const year = today.slice(0, 4);
    expect(
      (
        await as(bookkeeper, createTrip, C(), {
          body: trip(`${year}-01-10`, '1000', '1500', '400'),
        })
      ).status,
    ).toBe(201);
    expect(
      (await as(bookkeeper, createTrip, C(), { body: trip(`${year}-01-11`, '1400', '1600', '10') }))
        .status,
    ).toBe(400);
    expect(
      (
        await as(bookkeeper, createTrip, C(), {
          body: trip(`${year}-01-11`, '1500', '1600', '200'),
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await as(bookkeeper, createTrip, C(), {
          body: trip(`${year}-01-12`, '1500', '1600', '100'),
        })
      ).status,
    ).toBe(201);
    expect((await as(viewer, listTrips, C())).json.items.length).toBe(2);
    const cid = uuid();
    const r = await as(bookkeeper, reimburse, C(), {
      body: {
        vehicleId: v.json.id,
        periodStart: `${year}-01-01`,
        periodEnd: `${year}-12-31`,
        clientRequestId: cid,
      },
    });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    expect(r.json).toMatchObject({ km: '500.00', amount: expect.stringMatching(/^\d+\.\d{2}$/) });
    expect(r.json.notice).toMatch(/estimate/i);
    expect(
      (
        await as(bookkeeper, reimburse, C(), {
          body: {
            vehicleId: v.json.id,
            periodStart: `${year}-01-01`,
            periodEnd: `${year}-12-31`,
            clientRequestId: uuid(),
          },
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await as(viewer, reimburse, C(), {
          body: {
            vehicleId: v.json.id,
            periodStart: `${year}-01-01`,
            periodEnd: `${year}-12-31`,
            clientRequestId: uuid(),
          },
        })
      ).status,
    ).toBe(403);
    const stmt = await call(loanStatement, 'GET', `/?shareholderId=${holderId}`, {
      token: accountant.token,
      params: C(),
    });
    expect(
      (stmt.json.items as { sourceType: string }[]).some(
        (i) => i.sourceType === 'mileage_reimbursement',
      ),
    ).toBe(true);
    const vs = await as(viewer, listVehicles, C());
    expect(vs.json.annual[0]).toMatchObject({ totalKm: '600.0', businessKm: '500.0' });
    expect((await as(bob, listVehicles, { corporationId: corpA })).status).toBe(404);
  });

  it('recurring drafts: one draft per period, never issued, the contract moves on', async () => {
    const k = await as(alice, createContract, C(), {
      body: {
        clientId,
        contractNumber: 'R-1',
        title: 'Retainer',
        contractType: 'retainer',
        billingModel: 'recurring',
        monthlyRetainer: '1000.00',
        recurringCadence: 'monthly',
        recurringNextDate: `${today.slice(0, 8)}01`,
        startDate: `${today.slice(0, 4)}-01-01`,
        status: 'active',
      },
    });
    expect(k.status, JSON.stringify(k.json)).toBe(201);
    expect((await as(viewer, recurringDrafts, C(), { body: {} })).status).toBe(403);
    const r = await as(bookkeeper, recurringDrafts, C(), { body: {} });
    expect(r.status).toBe(200);
    expect(r.json.created.length).toBe(1);
    const inv = await as(viewer, getInvoice, { ...C(), invoiceId: r.json.created[0].invoiceId });
    expect(inv.json).toMatchObject({
      status: 'draft',
      subtotal: '1000.00',
      taxTotal: '130.00',
      invoiceNumber: null,
    });
    const again = await as(bookkeeper, recurringDrafts, C(), { body: {} });
    expect(again.json.created.length).toBe(0); // the next date is next month
  });
});

describe('bulk categorization', () => {
  it('moves drafts only, to a category with the same meal treatment, and says what it skipped', async () => {
    const cats = (await as(viewer, listCategories, C())).json.items as {
      id: string;
      name: string;
    }[];
    const software = cats.find((c) => c.name === 'Software subscriptions')!;
    const meals = cats.find((c) => c.name === 'Business meals')!;
    const draft = async (description: string) =>
      (
        await as(bookkeeper, createExpense, C(), {
          body: {
            expenseDate: today,
            description,
            categoryId: cats.find((c) => c.name === 'Office supplies')!.id,
            amountBeforeTax: '10.00',
            paidByType: 'bank_account',
            paidByBankAccountId: bankId,
          },
        })
      ).json.id as string;
    const [a, b] = [await draft('Bulk A'), await draft('Bulk B')];
    const posted = await draft('Bulk posted');
    expect(
      (await as(bookkeeper, postExpense, { ...C(), expenseId: posted }, { body: {} })).status,
    ).toBe(200);

    expect(
      (
        await as(viewer, bulkCategorize, C(), {
          body: { categoryId: software.id, expenseIds: [a] },
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await as(bookkeeper, bulkCategorize, C(), {
          body: { categoryId: software.id, expenseIds: [] },
        })
      ).status,
    ).toBe(400);

    const res = await as(bookkeeper, bulkCategorize, C(), {
      body: { categoryId: software.id, expenseIds: [a, b, posted] },
    });
    expect(res.status).toBe(200);
    expect((res.json.updated as string[]).sort()).toEqual([a, b].sort());
    expect((res.json.skipped as { id: string }[]).map((x) => x.id)).toEqual([posted]);
    expect((await as(viewer, getExpense, { ...C(), expenseId: a })).json.categoryName).toBe(
      'Software subscriptions',
    );

    // a meals category is a different tax treatment: nothing moves
    const toMeals = await as(bookkeeper, bulkCategorize, C(), {
      body: { categoryId: meals.id, expenseIds: [a] },
    });
    expect(toMeals.json.updated).toEqual([]);
    expect((toMeals.json.skipped as unknown[]).length).toBe(1);
  });
});

describe('payment void, write-off and refund', () => {
  const newInvoice = async (unitPrice: string) => {
    const r = await as(bookkeeper, createInvoice, C(), {
      body: {
        clientId,
        issueDate: today,
        lines: [{ description: 'Extra work', quantity: '1', unitPrice, taxCode: 'gst_hst' }],
      },
    });
    expect(r.status).toBe(201);
    expect(
      (await as(bookkeeper, issueInvoice, { ...C(), invoiceId: r.json.id }, { body: {} })).status,
    ).toBe(200);
    return r.json.id as string;
  };
  const pay = async (amount: string, allocations: { invoiceId: string; amount: string }[]) => {
    const r = await as(bookkeeper, createPayment, C(), {
      body: {
        clientId,
        bankAccountId: bankId,
        paymentDate: today,
        amount,
        method: 'etransfer',
        clientRequestId: uuid(),
        allocations,
      },
    });
    expect(r.status).toBe(201);
    return r.json.id as string;
  };

  it('voiding a payment puts the invoice balance back, and cannot be done by a bookkeeper', async () => {
    const inv = await newInvoice('100.00'); // 113.00 with HST
    const p = await pay('113.00', [{ invoiceId: inv, amount: '113.00' }]);
    expect((await as(viewer, getInvoice, { ...C(), invoiceId: inv })).json.derivedStatus).toBe(
      'paid',
    );
    const body = { voidDate: today, reason: 'Entered against the wrong client' };
    expect((await as(bookkeeper, voidPayment, { ...C(), paymentId: p }, { body })).status).toBe(
      403,
    );
    expect(
      (
        await as(
          accountant,
          voidPayment,
          { ...C(), paymentId: p },
          { body: { ...body, reason: 'x' } },
        )
      ).status,
    ).toBe(400);
    const v = await as(accountant, voidPayment, { ...C(), paymentId: p }, { body });
    expect(v.status).toBe(200);
    expect(
      (await as(accountant, voidPayment, { ...C(), paymentId: p }, { body })).json.entryId,
    ).toBe(v.json.entryId); // replay
    expect((await as(viewer, getInvoice, { ...C(), invoiceId: inv })).json).toMatchObject({
      balance: '113.00',
      derivedStatus: 'unpaid',
    });
    const listed = (await as(viewer, listPayments, C())).json.items as {
      id: string;
      voidedAt: string | null;
      unapplied: string;
    }[];
    const row = listed.find((x) => x.id === p)!;
    expect(row.voidedAt).not.toBeNull();
    expect(row.unapplied).toBe('0.00');
  });

  it('a write-off is review-required, never touches GST/HST, and the accountant clears it', async () => {
    const inv = await newInvoice('200.00'); // 226.00
    const body = {
      amount: '100.00',
      writtenOffOn: today,
      reason: 'Client is not responding',
      clientRequestId: uuid(),
    };
    expect((await as(bookkeeper, writeOff, { ...C(), invoiceId: inv }, { body })).status).toBe(403);
    expect(
      (
        await as(
          accountant,
          writeOff,
          { ...C(), invoiceId: inv },
          { body: { ...body, amount: '226.01', clientRequestId: uuid() } },
        )
      ).status,
    ).toBe(400);
    const w = await as(accountant, writeOff, { ...C(), invoiceId: inv }, { body });
    expect(w.status).toBe(201);
    expect((await as(accountant, writeOff, { ...C(), invoiceId: inv }, { body })).json.id).toBe(
      w.json.id,
    ); // replay
    expect((await as(viewer, getInvoice, { ...C(), invoiceId: inv })).json.balance).toBe('126.00');
    const rest = await as(
      accountant,
      writeOff,
      { ...C(), invoiceId: inv },
      { body: { ...body, amount: '126.00', clientRequestId: uuid() } },
    );
    expect(rest.status).toBe(201);
    expect((await as(viewer, getInvoice, { ...C(), invoiceId: inv })).json.derivedStatus).toBe(
      'written_off',
    );
    const listed = (await as(viewer, listWriteOffs, C())).json.items as {
      id: string;
      reviewStatus: string;
    }[];
    expect(listed.find((x) => x.id === w.json.id)!.reviewStatus).toBe('review_required');
    expect((await as(alice, reviewWriteOff, { ...C(), writeOffId: w.json.id })).status).toBe(403);
    expect((await as(accountant, reviewWriteOff, { ...C(), writeOffId: w.json.id })).status).toBe(
      200,
    );
    expect(
      (
        (await as(viewer, listWriteOffs, C())).json.items as { id: string; reviewStatus: string }[]
      ).find((x) => x.id === w.json.id)!.reviewStatus,
    ).toBe('reviewed');
    expect(
      (
        await as(
          accountant,
          voidInvoice,
          { ...C(), invoiceId: inv },
          { body: { voidDate: today, reason: 'Void after a write-off' } },
        )
      ).status,
    ).toBe(400);
  });

  it('a refund is capped at the unapplied amount, and a refunded payment cannot be voided', async () => {
    const inv = await newInvoice('10.00'); // 11.30
    const p = await pay('50.00', [{ invoiceId: inv, amount: '11.30' }]); // 38.70 unapplied
    const body = {
      paymentId: p,
      bankAccountId: bankId,
      refundDate: today,
      amount: '38.70',
      method: 'etransfer',
      clientRequestId: uuid(),
    };
    expect((await as(bookkeeper, createRefund, C(), { body })).status).toBe(403);
    expect(
      (
        await as(accountant, createRefund, C(), {
          body: { ...body, amount: '38.71', clientRequestId: uuid() },
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await as(accountant, createRefund, C(), {
          body: { ...body, creditNoteId: uuid(), clientRequestId: uuid() },
        })
      ).status,
    ).toBe(400);
    const r = await as(accountant, createRefund, C(), { body });
    expect(r.status).toBe(201);
    expect((await as(accountant, createRefund, C(), { body })).json.id).toBe(r.json.id); // replay
    expect(
      (await as(viewer, listPayments, C())).json.items.find((x: { id: string }) => x.id === p)
        .unapplied,
    ).toBe('0.00');
    expect(
      ((await as(viewer, listRefunds, C())).json.items as { id: string }[]).some(
        (x) => x.id === r.json.id,
      ),
    ).toBe(true);
    expect(
      (
        await as(
          accountant,
          voidPayment,
          { ...C(), paymentId: p },
          { body: { voidDate: today, reason: 'Refunded already' } },
        )
      ).status,
    ).toBe(400);
  });
});

describe('tenant isolation of every new resource', () => {
  it('another workspace gets 404 on every path, and an id of another corporation is 404 inside mine', async () => {
    const other = { corporationId: corpA };
    const checks: [RouteHandler, Record<string, string>, unknown?][] = [
      [listInvoices, other],
      [createInvoice, other, { clientId, issueDate: today, lines: [] }],
      [getInvoice, { ...other, invoiceId }],
      [issueInvoice, { ...other, invoiceId }, {}],
      [invoicePdf, { ...other, invoiceId }],
      [listPayments, other],
      [listCreditNotes, other],
      [listExpenses, other],
      [listCategories, other],
      [listAccounts, other],
      [createTransfer, other, {}],
      [createOtherIncome, other, {}],
      [postAdjustment, other, {}],
      [bulkCategorize, other, {}],
      [listRefunds, other],
      [listWriteOffs, other],
      [taxRates, other],
    ];
    for (const [h, params, body] of checks)
      expect((await as(bob, h, params, body ? { body } : {})).status, METHOD_OF.get(h)).toBe(404);
    expect((await as(bob, getInvoice, { corporationId: corpB, invoiceId })).status).toBe(404);
    expect((await as(alice, getInvoice, { ...C(), invoiceId: uuid() })).status).toBe(404);
    expect((await as(alice, listInvoices, C())).json.total).toBeGreaterThan(0);
    expect(
      ((await as(bob, listInvoices, { corporationId: corpB })).json.items as { id: string }[]).some(
        (i) => i.id === invoiceId,
      ),
    ).toBe(false);
  });
});

describe('concurrency (real parallel requests, separate transactions)', () => {
  const draft = async (desc: string) => {
    const r = await as(bookkeeper, createInvoice, C(), {
      body: {
        clientId,
        issueDate: today,
        lines: [{ description: desc, quantity: '1', unitPrice: '10.00', taxCode: 'gst_hst' }],
      },
    });
    expect(r.status).toBe(201);
    return r.json.id as string;
  };

  it('eight invoices issued at the same moment get eight different, consecutive numbers', async () => {
    const ids = await Promise.all(Array.from({ length: 8 }, (_v, i) => draft(`Concurrent ${i}`)));
    const res = await Promise.all(
      ids.map((id) => as(bookkeeper, issueInvoice, { ...C(), invoiceId: id }, { body: {} })),
    );
    expect(res.map((r) => r.status)).toEqual(Array(8).fill(200));
    const numbers = (
      await Promise.all(ids.map((id) => as(viewer, getInvoice, { ...C(), invoiceId: id })))
    ).map((r) => Number(String(r.json.invoiceNumber).replace(/\D/g, '')));
    expect(new Set(numbers).size).toBe(8);
    const sorted = [...numbers].sort((a, b) => a - b);
    expect(sorted[7]! - sorted[0]!).toBe(7); // gapless: nothing skipped
  });

  it('the same draft issued twice at once posts once', async () => {
    const id = await draft('Twice');
    const res = await Promise.all(
      [1, 2, 3].map(() => as(bookkeeper, issueInvoice, { ...C(), invoiceId: id }, { body: {} })),
    );
    expect(res.every((r) => r.status === 200)).toBe(true);
    expect(new Set(res.map((r) => r.json.entryId)).size).toBe(1);
  });

  it('one unbilled time entry cannot land on two drafts', async () => {
    expect(
      (
        await as(bookkeeper, createTime, C(), {
          body: { contractId, date: `${month}-04`, quantity: '1', unit: 'hours' },
        })
      ).status,
    ).toBe(201);
    const [a, b] = await Promise.all([draft('Race A'), draft('Race B')]);
    const res = await Promise.all(
      [a, b].map((id) => as(bookkeeper, addTime, { ...C(), invoiceId: id }, { body: {} })),
    );
    expect(res.map((r) => r.status).sort()).toEqual([200, 400]);
  });

  it('two first postings on two new bank accounts at once choose different account numbers', async () => {
    const [b1, b2, b3] = await Promise.all(
      ['Race Bank 1', 'Race Bank 2', 'Race Bank 3'].map(
        async (n) =>
          (await as(alice, createBank, C(), { body: { name: n, accountType: 'chequing' } })).json
            .id as string,
      ),
    );
    const res = await Promise.all(
      [b1, b2, b3].map((b) =>
        as(bookkeeper, createOtherIncome, C(), {
          body: {
            receivedDate: today,
            bankAccountId: b,
            description: 'First posting',
            amount: '1.00',
            clientRequestId: uuid(),
          },
        }),
      ),
    );
    expect(res.map((r) => r.status)).toEqual([201, 201, 201]);
    const codes = (
      (await as(accountant, listAccounts, C())).json.items as {
        code: string;
        systemKey: string | null;
      }[]
    )
      .filter((a) => a.systemKey?.startsWith('bank:'))
      .map((a) => a.code);
    expect(new Set(codes).size).toBe(codes.length);
  });
});
