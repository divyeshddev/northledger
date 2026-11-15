import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { seedBusiness, type Seeded } from './seed';

/**
 * The Phase 4 story through the real UI: invoice from unbilled time, issue, PDF, a partial payment and the balance; an
 * expense paid personally by a shareholder and the shareholder loan statement; axe on the new pages in both themes. Nothing is mocked.
 */
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
test.describe.configure({ mode: 'serial' });
let seeded: Seeded;
test.use({ storageState: { cookies: [], origins: [] } });
test.beforeAll(async () => {
  test.setTimeout(120_000);
  seeded = await seedBusiness('finance');
});

async function axe(page: Page, label: string) {
  const r = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  const summary = r.violations.map(
    (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`,
  );
  expect(summary, `${label}\n${summary.join('\n')}`).toEqual([]);
}

test('time → invoice → issue → PDF → partial payment → balance; personal expense → loan statement', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await page.context().addCookies(seeded.cookies);
  await page.goto('/invoices');
  // place of supply for the client (the seed leaves it empty) through the app's own API
  await page.evaluate(
    async ([corp, client]) => {
      const r = await fetch(`/api/v1/corporations/${corp}/clients/${client}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ provinceForTax: 'ON' }),
      });
      if (!r.ok) throw new Error(await r.text());
    },
    [seeded.corporationId, seeded.clientId],
  );
  await page.reload();

  await expect(page.getByRole('heading', { name: 'Invoices' })).toBeVisible();
  await axe(page, 'invoices empty');
  await page.getByRole('button', { name: 'New invoice' }).first().click();
  await page.getByLabel('Client *').selectOption({ label: 'Northwind Traders' });
  await page.getByRole('button', { name: 'Create draft' }).click();
  await expect(page.getByRole('heading', { name: 'Draft invoice' })).toBeVisible();

  await page.getByRole('button', { name: 'Add unbilled time' }).click();
  await expect(page.getByLabel('Line 1 description')).toHaveValue(/hours/);
  await expect(page.getByRole('cell', { name: /^after save$/ })).toHaveCount(0);
  await axe(page, 'invoice draft');
  for (const scheme of ['light', 'dark'] as const) {
    await page.setViewportSize({ width: 390, height: 900 });
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    await axe(page, `invoice draft mobile ${scheme}`);
    await page.screenshot({
      path: `test-results/screens/finance-invoice-draft__mobile__${scheme}.png`,
      fullPage: true,
    });
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ colorScheme: 'light' });
  await page.getByRole('button', { name: 'Issue invoice' }).click();
  await expect(page.getByRole('heading', { name: /Invoice INV-\d{4}/ })).toBeVisible();
  await expect(page.getByText('Unpaid').first()).toBeVisible();

  // PDF from the frozen snapshot
  const href = await page.getByRole('link', { name: /PDF/ }).getAttribute('href');
  const pdf = await page.request.get(href!);
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()['content-type']).toBe('application/pdf');
  expect((await pdf.body()).subarray(0, 5).toString('latin1')).toBe('%PDF-');
  (await import('node:fs')).mkdirSync('test-results/screens', { recursive: true });
  (await import('node:fs')).writeFileSync(
    'test-results/screens/finance-invoice.pdf',
    await pdf.body(),
  );

  // partial payment
  await page.getByRole('button', { name: 'Record payment' }).click();
  await page.getByLabel('Received into *').selectOption({ label: 'Business chequing' });
  await page.getByLabel('Amount received *').fill('100.00');
  await page.getByLabel('Apply to this invoice').fill('100.00');
  await page.getByLabel('Method *').selectOption('etransfer');
  await page.getByRole('button', { name: 'Record payment' }).last().click();
  await expect(page.getByText('Partially paid').first()).toBeVisible();
  await expect(page.getByText('Payments applied')).toBeVisible();
  await axe(page, 'invoice issued');

  // an expense paid personally by the shareholder, 50% business
  await page.goto('/expenses');
  await page.getByRole('button', { name: 'New expense' }).first().click();
  await page.getByLabel('Description *').fill('Router for the home office');
  await page
    .getByLabel('Category *')
    .selectOption({ label: 'Office and operating: Office supplies' });
  await page.getByLabel('Amount before tax *').fill('100.00');
  await page.getByLabel('GST/HST on the receipt').fill('13.00');
  await page.getByLabel('Business use %').fill('50');
  await page.getByLabel('Paid by *').selectOption('shareholder');
  await page.getByLabel('Shareholder who paid *').selectOption({ label: 'Morgan Contractor' });
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByText('Router for the home office')).toBeVisible();
  await page.getByRole('button', { name: 'Post' }).click();
  await expect(
    page.getByRole('row', { name: /Router for the home office/ }).getByText('Posted'),
  ).toBeVisible();
  await axe(page, 'expenses');

  await page.goto('/shareholder-loan');
  await expect(page.getByRole('heading', { name: 'Shareholder loan' })).toBeVisible();
  await page
    .getByRole('combobox', { name: 'Shareholder' })
    .selectOption({ label: 'Morgan Contractor' });
  await expect(page.getByRole('cell', { name: 'expense' }).first()).toBeVisible();
  await expect(page.getByText(/Closing balance/)).toContainText('$');
  await axe(page, 'shareholder loan');
});

test('receipts: void a payment, refund an unapplied one, write off the rest of the invoice', async ({
  page,
}) => {
  test.setTimeout(180_000);
  await page.context().addCookies(seeded.cookies);
  await page.goto('/receipts');
  await expect(page.getByRole('heading', { name: 'Receipts' })).toBeVisible();
  const first = page.getByRole('row').filter({ hasText: 'e-Transfer' });
  await expect(first.first()).toBeVisible();
  await axe(page, 'receipts');
  await page.screenshot({ path: 'test-results/screens/finance-receipts.png', fullPage: true });

  // void the 100.00 payment: the invoice owes the money again
  await first.first().getByRole('button', { name: 'Void' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Reason *').fill('Recorded against the wrong invoice');
  await dialog.getByRole('button', { name: 'Void receipt' }).click();
  await expect(page.getByText('Voided').first()).toBeVisible();

  // a receipt held unapplied, applied to the invoice from the Receipts screen
  await page.goto('/invoices');
  await page
    .getByRole('link', { name: /INV-\d{4}/ })
    .first()
    .click();
  await page.getByRole('button', { name: 'Record payment' }).click();
  await page.getByLabel('Received into *').selectOption({ label: 'Business chequing' });
  await page.getByLabel('Amount received *').fill('20.00');
  await page.getByLabel('Apply to this invoice').fill('0');
  await page.getByLabel('Method *').selectOption('etransfer');
  await page.getByRole('button', { name: 'Record payment' }).last().click();
  await page.goto('/receipts');
  await page
    .getByRole('row')
    .filter({ hasText: 'Part not applied' })
    .getByRole('button', { name: 'Apply' })
    .click();
  const apply = page.getByRole('dialog');
  await apply.getByLabel('Invoice *').selectOption({ index: 1 });
  await apply.getByRole('button', { name: 'Apply' }).click();
  await expect(page.getByText('Part not applied')).toHaveCount(0);

  // a new receipt that is not applied to the invoice, then refund it
  await page.goto('/invoices');
  await page
    .getByRole('link', { name: /INV-\d{4}/ })
    .first()
    .click();
  await expect(page.getByRole('button', { name: 'Record payment' })).toBeVisible();
  await page.getByRole('button', { name: 'Record payment' }).click();
  await page.getByLabel('Received into *').selectOption({ label: 'Business chequing' });
  await page.getByLabel('Amount received *').fill('50.00');
  await page.getByLabel('Apply to this invoice').fill('0');
  await page.getByLabel('Method *').selectOption('etransfer');
  await page.getByRole('button', { name: 'Record payment' }).last().click();
  await page.goto('/receipts');
  await expect(page.getByText('Part not applied').first()).toBeVisible();
  await page
    .getByRole('row')
    .filter({ hasText: 'Part not applied' })
    .getByRole('button', { name: 'Refund' })
    .click();
  const refund = page.getByRole('dialog');
  await refund.getByLabel('Paid from *').selectOption({ label: 'Business chequing' });
  await expect(refund.getByLabel('Amount *')).toHaveValue('50.00');
  await refund.getByLabel('Method *').selectOption('etransfer');
  await refund.getByRole('button', { name: 'Refund' }).click();
  await expect(page.getByRole('heading', { name: 'Refunds' })).toBeVisible();
  await axe(page, 'receipts with a refund');

  await page.goto('/credit-notes');
  await expect(page.getByRole('heading', { name: 'Credit notes' })).toBeVisible();
  await axe(page, 'credit notes');

  // write off what the client still owes
  await page.goto('/invoices');
  await page
    .getByRole('link', { name: /INV-\d{4}/ })
    .first()
    .click();
  await page.getByRole('button', { name: 'Write off' }).click();
  const wo = page.getByRole('dialog');
  await wo.getByLabel('Amount to write off *').fill('10.00');
  await wo.getByLabel('Reason *').fill('Client disputes part of it');
  await wo.getByRole('button', { name: 'Write off' }).click();
  await expect(page.getByText(/flagged for your accountant to review/).first()).toBeVisible();
  // a second write-off on the same screen is a new request, not a replay of the first
  await page.getByRole('button', { name: 'Write off' }).click();
  const wo2 = page.getByRole('dialog');
  await wo2.getByLabel('Reason *').fill('Client closed the business');
  await wo2.getByRole('button', { name: 'Write off' }).click();
  await expect(page.getByText(/flagged for your accountant to review/).first()).toBeVisible();
  await expect(page.getByText('Written off').first()).toBeVisible();
  await axe(page, 'invoice written off');
});

test('add an account, then post an adjusting entry that uses it', async ({ page }) => {
  test.setTimeout(120_000);
  await page.context().addCookies(seeded.cookies);
  await page.goto('/settings/accounting');
  await expect(page.getByRole('heading', { name: 'Chart of accounts' })).toBeVisible();
  await page.getByRole('button', { name: 'Add an account' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Account number *').fill('6990');
  await dialog.getByLabel('Type *').selectOption('expense');
  await dialog.getByLabel('Name *').fill('E2E sundry');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('cell', { name: 'E2E sundry' })).toBeVisible();
  await axe(page, 'accounting setup');

  await page.goto('/adjustments');
  await page.getByLabel('What is this for? *').fill('E2E reclassification');
  await page.getByLabel('Line 1 account').selectOption({ label: '6990 E2E sundry' });
  await page.getByLabel('Line 1 debit').fill('5.00');
  await page.getByLabel('Line 2 account').selectOption({ index: 1 });
  await page.getByLabel('Line 2 credit').fill('5.00');
  await expect(page.getByRole('status').filter({ hasText: 'Balanced' })).toBeVisible();
  await page.getByRole('button', { name: 'Post adjustment' }).click();
  await expect(page.getByText('The adjustment was posted to the books.')).toBeVisible();
});

for (const theme of ['light', 'dark'] as const) {
  test(`new pages are accessible and readable in ${theme} mode at phone width`, async ({
    page,
  }) => {
    await page.context().addCookies(seeded.cookies);
    await page.setViewportSize({ width: 390, height: 800 });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
    for (const path of [
      '/invoices',
      '/receipts',
      '/credit-notes',
      '/expenses',
      '/shareholder-loan',
      '/mileage',
      '/settings/accounting',
      '/adjustments',
    ]) {
      await page.goto(path);
      await expect(page.locator('h1')).toBeVisible();
      await axe(page, `${path} ${theme} mobile`);
    }
  });
}
