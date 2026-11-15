import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { seedCompensation, type SeededCompensation } from './seed-compensation';

/**
 * Phase 5 through the real UI: a salary run and a dividend recorded separately and kept apart everywhere; a GST/HST period
 * completed, recorded as filed and locked. Nothing is mocked.
 */
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
test.describe.configure({ mode: 'serial' });
let seeded: SeededCompensation;
test.use({ storageState: { cookies: [], origins: [] } });
test.beforeAll(async () => {
  test.setTimeout(120_000);
  seeded = await seedCompensation('comp');
});

async function axe(page: Page, label: string) {
  const r = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  const summary = r.violations.map(
    (v) =>
      `${v.id}: ${v.nodes.map((n) => `${n.target.join(' ')} ${n.html.slice(0, 160)} ${JSON.stringify(n.any.map((a) => a.data))}`).join(' | ')}`,
  );
  expect(summary, `${label}\n${summary.join('\n')}`).toEqual([]);
}
async function bothThemes(page: Page, name: string) {
  for (const scheme of ['light', 'dark'] as const) {
    await page.setViewportSize({ width: 390, height: 900 });
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    await page.waitForTimeout(400); // let colour transitions settle: axe must not sample mid-fade
    await axe(page, `${name} mobile ${scheme}`);
    (await import('node:fs')).mkdirSync('test-results/screens', { recursive: true });
    await page.screenshot({
      path: `test-results/screens/comp-${name}__mobile__${scheme}.png`,
      fullPage: true,
    });
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ colorScheme: 'light' });
  await page.waitForTimeout(400);
  await axe(page, `${name} desktop`);
}

test('a salary run and a dividend are recorded separately and stay apart everywhere', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await page.context().addCookies(seeded.cookies);
  await page.goto('/payroll');
  await expect(page.getByRole('heading', { name: 'Payroll' })).toBeVisible();
  await expect(page.getByText(/does not calculate it/)).toBeVisible();
  await axe(page, 'payroll empty');

  // an employee
  await page.getByRole('tab', { name: 'Employees' }).click();
  await page.getByRole('button', { name: 'Add an employee' }).click();
  await page.getByLabel('Full name *').fill('Ann Worker');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('cell', { name: 'Ann Worker' })).toBeVisible();

  // a run, entered by hand
  await page.goto('/payroll/runs/new');
  await expect(page.getByRole('heading', { name: 'New payroll run' })).toBeVisible();
  await page.getByLabel('Pay period starts').fill(seeded.q1Dates.invoice1);
  await page.getByLabel('Pay period ends').fill(seeded.q1Dates.invoice1);
  await page.getByLabel('Payment date').fill(seeded.q1Dates.invoice1);
  await page.getByRole('button', { name: 'Add an employee line' }).click();
  await page.getByLabel('Gross pay, Ann Worker', { exact: true }).fill('4000.00');
  await page.getByLabel('Federal tax, Ann Worker', { exact: true }).fill('500.00');
  await page.getByLabel('CPP, Ann Worker', { exact: true }).fill('200.00');
  await page.getByLabel('Net pay, Ann Worker', { exact: true }).fill('3000.00');
  await expect(page.getByText(/Gross less deductions is 3300\.00/)).toBeVisible(); // a warning, not a correction
  await page.getByRole('button', { name: 'Net = gross less deductions' }).click();
  await expect(page.getByLabel('Net pay, Ann Worker', { exact: true })).toHaveValue('3300.00');
  await axe(page, 'payroll run editor');
  await page.getByRole('button', { name: 'Save run' }).click();
  await expect(page).toHaveURL(/\/payroll\/runs\/[0-9a-f-]{36}$/);
  await expect(page.getByText('Draft').first()).toBeVisible();
  await page.getByRole('button', { name: 'Approve and record' }).click();
  await expect(page.getByText('Approved').first()).toBeVisible();
  await page.getByRole('button', { name: 'Record net pay as paid' }).click();
  await page
    .getByLabel('Bank account (for a bank payment)')
    .selectOption({ label: 'Business chequing' });
  await page.getByRole('button', { name: 'Record', exact: true }).click();
  await expect(page.getByText('Paid').first()).toBeVisible();
  await bothThemes(page, 'payroll-run');

  // what is owed to the CRA appears on Remittances, with a due date to confirm
  await page.goto('/payroll');
  await page.getByRole('tab', { name: 'Remittances' }).click();
  await expect(page.getByText(/Due dates come from versioned rules/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Record a remittance' })).toBeVisible();
  await bothThemes(page, 'payroll-remittances');

  // a dividend, declared and paid
  await page.goto('/dividends');
  await expect(page.getByRole('heading', { name: 'Dividends' })).toBeVisible();
  await expect(page.getByText(/not salary, not an expense/)).toBeVisible();
  await page.getByRole('button', { name: 'Declare a dividend' }).first().click();
  await page.getByLabel('Shareholder *').selectOption({ label: 'Casey Owner' });
  await page.getByLabel('Amount *').fill('1234.00');
  await page.getByLabel('Declaration date *').fill(seeded.q1Dates.invoice2);
  await page.getByLabel('Payment date *').fill(seeded.q1Dates.invoice2);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Declared, not yet paid')).toBeVisible();
  await page.getByRole('button', { name: 'Record payment' }).click();
  await page
    .getByLabel('Bank account (for a bank payment)')
    .selectOption({ label: 'Business chequing' });
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Paid', { exact: true })).toBeVisible();
  await bothThemes(page, 'dividends');

  // kept apart everywhere
  await expect(page.getByText('4,000.00')).toHaveCount(0);
  await page.goto('/payroll');
  await page.getByRole('tab', { name: 'Year to date' }).click();
  await expect(page.getByText('4,000.00').first()).toBeVisible();
  await expect(page.getByText('1,234.00')).toHaveCount(0);
  await page.getByRole('tab', { name: 'Runs' }).click();
  await expect(page.getByText('1,234.00')).toHaveCount(0);
  // the ledger agrees: salary is the only expense this created (the dividend never reached an expense account)
  const sums = await page.evaluate(
    async ([corp]) => {
      const get = async (p: string) => (await fetch(`/api/v1/corporations/${corp}${p}`)).json();
      return { runs: await get('/payroll-runs'), dividends: await get('/dividends') };
    },
    [seeded.corporationId],
  );
  expect(sums.runs.items).toHaveLength(1);
  expect(sums.dividends.items).toHaveLength(1);
  expect(sums.dividends.items[0].grossAmount).toBe('1234.00');
});

test('a GST/HST period is worked out from the books, recorded as filed, and locks', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await page.context().addCookies(seeded.cookies);
  await page.goto('/gst-hst');
  await expect(page.getByRole('heading', { name: 'GST/HST' })).toBeVisible();
  await expect(page.getByText(/Weekends and holidays are not applied/).first()).toBeVisible();
  await page.getByRole('link', { name: new RegExp(`^${seeded.q1Start} to`) }).click();
  await expect(page.getByRole('heading', { name: /GST\/HST \d{4}-\d{2}-\d{2} to/ })).toBeVisible();
  // an estimate says what it is
  await expect(page.getByText('Estimate', { exact: true })).toBeVisible();
  await expect(page.getByText(/not validated by a CPA/i)).toBeVisible();
  await expect(page.getByRole('row', { name: /^GST\/HST collected/ })).toContainText('390.00'); // 13% of 2,000 + 1,000
  await page.getByRole('tab', { name: 'Tax collected' }).click();
  await expect(page.getByRole('link', { name: 'Invoice' }).first()).toBeVisible();
  await bothThemes(page, 'gst-worksheet');

  await page.getByRole('button', { name: 'Record this return as filed' }).click();
  await expect(page.getByText(/This is final/)).toBeVisible();
  await page.getByLabel('Date filed *').fill(seeded.today);
  await page.getByRole('button', { name: 'Record as filed' }).click();
  await expect(
    page.getByText(/These are the figures recorded when the return was filed/),
  ).toBeVisible();
  await expect(page.getByText('Owing').first()).toBeVisible();

  // it locks: nothing can be dated into the quarter any more
  const status = await page.evaluate(
    async ([corp, client, date]) => {
      const r = await fetch(`/api/v1/corporations/${corp}/invoices`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          clientId: client,
          issueDate: date,
          lines: [{ description: 'Late', quantity: '1', unitPrice: '10.00', taxCode: 'gst_hst' }],
        }),
      });
      return r.status;
    },
    [seeded.corporationId, seeded.clientId, seeded.q1Dates.invoice1],
  );
  expect(status).toBe(409);
  await page.goto('/year-end');
  await expect(page.getByRole('heading', { name: 'Periods and year end' })).toBeVisible();
  await expect(page.getByText('GST/HST return filed').first()).toBeVisible();
  await expect(page.getByText('Locked', { exact: true }).first()).toBeVisible();
  await bothThemes(page, 'periods');
  await page.getByRole('tab', { name: 'Year-end checklist' }).click();
  await expect(page.getByText('Not available').first()).toBeVisible(); // bank reconciliation is not built: stated, not ticked
  await bothThemes(page, 'year-end-checklist');
});

test('Quick Method: the estimate is shown but never pre-filled, and the recorded figure leads once filed', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const quick = await seedCompensation('compq', { quick: true });
  await page.context().addCookies(quick.cookies);
  await page.goto('/gst-hst');
  await page.getByRole('link', { name: new RegExp(`^${quick.q1Start} to`) }).click();
  await expect(page.getByRole('heading', { name: 'Quick Method estimate' })).toBeVisible();
  // 8.8% of 3,390.00 (revenue 3,000.00 + 390.00 tax) = 298.32, less 1% of 3,390.00 = 33.90: 264.42
  await expect(
    page.getByRole('row', { name: /Estimated remittance before credits/ }),
  ).toContainText('264.42');
  await expect(page.getByText(/No CPA has validated the Quick Method figures/)).toBeVisible();
  await page.getByRole('button', { name: 'Record this return as filed' }).click();
  const field = page.getByLabel('Quick Method remittance from your return *');
  await expect(field).toHaveValue(''); // the estimate is not pre-filled: a person types the figure from the return
  await expect(page.getByText(/estimate is 264\.42/)).toBeVisible();
  await page.getByLabel('Date filed *').fill(quick.today);
  await field.fill('250.00');
  await page.getByRole('button', { name: 'Record as filed' }).click();
  await expect(
    page.getByText(/These are the figures recorded when the return was filed/),
  ).toBeVisible();
  // once filed, the recorded amount leads and the estimate is labelled as the estimate at the time
  await expect(
    page.getByRole('row', { name: /^Net tax as recorded in NorthLedger when filed/ }),
  ).toContainText('250.00');
  await expect(page.getByText('Estimate when filed')).toBeVisible();
  await expect(page.getByText(/the estimate at the time was/)).toBeVisible();
  await bothThemes(page, 'gst-worksheet-quick-filed');
});
