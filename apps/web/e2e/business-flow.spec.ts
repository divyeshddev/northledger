import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { mailLink } from './mail';

/**
 * The Phase 3 story through the real UI against the local Supabase stack: register, confirm by email, onboard, set up the
 * corporation, create a client with contacts, a contract, time entries on the weekly grid, a supplier, and upload, preview and
 * tag a document. Nothing is mocked.
 */
const PASSWORD = 'correct horse battery staple 42';
test.use({ storageState: { cookies: [], origins: [] } });

const PDF = Buffer.from(
  '%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n',
);
// a 1x1 transparent PNG
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR4nGNgYAAAAAMAAWgmWQ0AAAAASUVORK5CYII=',
  'base64',
);
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function axe(page: Page, label: string) {
  const r = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  const summary = r.violations.map(
    (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`,
  );
  expect(summary, `${label}\n${summary.join('\n')}`).toEqual([]);
}

test('register → onboard → set up → client, contract, time, supplier, document', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const email = `flow-${Date.now().toString(36)}@example.test`;
  const cspErrors: string[] = [];
  page.on(
    'console',
    (m) => /content security policy|refused to/i.test(m.text()) && cspErrors.push(m.text()),
  );

  // register and confirm by email
  await page.goto('/register');
  await page.getByLabel('Full name').fill('Flo Contractor');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Confirm password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByText('Check your email')).toBeVisible();
  await page.goto(await mailLink(email));
  if (/\/login/.test(page.url())) {
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Log in', exact: true }).click();
  }

  // onboarding: workspace and corporation
  await expect(page).toHaveURL(/\/onboarding/);
  await page.getByLabel('Workspace name').fill('Flo Workspace');
  await page.getByLabel('Corporation legal name').fill('Flo Consulting Inc.');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page).toHaveURL(/\/setup/);

  // guided setup: step 1 about you
  await expect(page.getByRole('heading', { name: 'Set up Flo Consulting Inc.' })).toBeVisible();
  await expect(page.getByLabel('Your name *')).toHaveValue('Flo Contractor');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Saved.')).toBeVisible();
  await page.getByRole('button', { name: 'Continue' }).click();

  // step 2: business profile and a shareholder
  await expect(page.getByRole('heading', { name: 'Business profile' })).toBeVisible();
  await page.getByLabel('Address', { exact: true }).fill('1 King St W');
  await page.getByLabel('City').fill('Toronto');
  await page.getByLabel('Industry').fill('Software');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Saved.')).toBeVisible();
  await page.getByRole('button', { name: 'Add a shareholder' }).first().click();
  const dlg = page.getByRole('dialog', { name: 'Add a shareholder' });
  await dlg.getByLabel('Name *').fill('Flo Contractor');
  await dlg.getByLabel('Share class *').fill('Common');
  await dlg.getByLabel('Ownership % *').fill('100');
  await dlg.getByRole('button', { name: 'Add shareholder' }).click();
  await expect(page.getByRole('heading', { name: 'Flo Contractor' })).toBeVisible();
  await expect(page.getByText('100%')).toBeVisible();
  await axe(page, 'setup step 2');
  await page.getByRole('button', { name: 'Continue' }).click();

  // step 3: GST/HST, then skip the bank accounts
  await expect(page.getByRole('heading', { name: 'GST/HST and payroll' })).toBeVisible();
  await page.getByLabel('GST/HST number *').fill('123456789RT0001');
  await page.getByLabel('Effective from *').first().fill('2026-01-01');
  await page.getByRole('button', { name: 'Save registration' }).click();
  await expect(page.getByText('Registered: 123456789RT0001')).toBeVisible();
  await page.getByRole('button', { name: 'Skip for now' }).click();

  // step 4: first client, first contract
  await expect(page.getByRole('heading', { name: 'Your first client' })).toBeVisible();
  await page.getByLabel('Client name *').fill('Northwind Traders');
  await page.getByLabel('Contact name').fill('Pat Payer');
  await page.getByLabel('Contact email').fill('pat@northwind.test');
  await page.getByRole('button', { name: 'Create client' }).click();
  await expect(page.getByText('You have added a client')).toBeVisible();
  await expect(page.getByLabel('Title *')).toBeVisible();
  await page.getByLabel('Client *').selectOption({ label: 'Northwind Traders' });
  await page.getByLabel('Title *').fill('Platform engineering');
  await page.getByLabel('Hourly rate *').fill('150.00');
  await page.getByLabel('Status').selectOption('active');
  await page.getByRole('button', { name: 'Create contract' }).click();
  await expect(page.getByText('You have added a contract')).toBeVisible();
  // opening balances: leave them for the accountant
  await page.getByLabel("I'll ask my accountant").check();
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByText('Draft saved.')).toBeVisible();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(
    page
      .getByRole('heading', { name: 'You are all set' })
      .or(page.getByRole('heading', { name: 'Where you are' })),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Go to the dashboard' }).click();
  await expect(page).toHaveURL(/\/dashboard/);

  // clients: list, detail, contacts, contracts tab
  await page.getByRole('link', { name: 'Clients' }).first().click();
  await expect(page.getByRole('link', { name: 'Northwind Traders' })).toBeVisible();
  await page.getByLabel('Search clients').fill('north');
  await expect(page.getByRole('link', { name: 'Northwind Traders' })).toBeVisible();
  await page.getByLabel('Search clients').fill('zzz');
  await expect(page.getByText('No clients match')).toBeVisible();
  await page.getByLabel('Search clients').fill('');
  await page.getByRole('link', { name: 'Northwind Traders' }).click();
  await expect(page.getByRole('heading', { name: 'Northwind Traders' })).toBeVisible();
  await page.getByRole('tab', { name: /Contacts/ }).click();
  await page.getByRole('button', { name: 'Add contact' }).click();
  const contact = page.getByRole('dialog', { name: 'Add contact' });
  await contact.getByLabel('Name *').fill('Sam Second');
  await contact.getByLabel('Email').fill('sam@northwind.test');
  await contact.getByRole('button', { name: 'Add contact' }).click();
  await expect(page.getByRole('cell', { name: 'Sam Second', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Make main: Sam Second' }).click();
  await expect(
    page.getByRole('row', { name: /Sam Second/ }).getByText('Main contact'),
  ).toBeVisible();
  await page.getByRole('tab', { name: /Contracts/ }).click();
  await expect(page.getByRole('link', { name: /C-0001 · Platform engineering/ })).toBeVisible();
  await page.getByRole('tab', { name: 'Activity' }).click();
  await expect(page.getByText('Client added')).toBeVisible();
  await axe(page, 'client detail');

  // contract detail
  await page.getByRole('tab', { name: /Contracts/ }).click();
  await page.getByRole('link', { name: /C-0001 · Platform engineering/ }).click();
  await expect(page.getByRole('heading', { name: 'Platform engineering' })).toBeVisible();
  await expect(page.getByText('$150.00')).toBeVisible();
  await axe(page, 'contract detail');

  // time: weekly grid
  await page.getByRole('link', { name: 'Time', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Weekly timesheet' })).toBeVisible();
  const cell = page.getByLabel(/^Hours on .* for C-0001/).first();
  await cell.fill('7.5');
  await cell.press('Enter');
  await expect(page.getByRole('cell', { name: '7.50' }).first()).toBeVisible();
  await expect(page.getByRole('region', { name: 'Entries this week' })).toContainText('7.50 h');
  await page
    .getByLabel(/^Hours on .* for C-0001/)
    .nth(1)
    .fill('25');
  await page
    .getByLabel(/^Hours on .* for C-0001/)
    .nth(1)
    .press('Enter');
  await expect(page.getByText('An entry cannot be more than 24 hours.')).toBeVisible();
  await axe(page, 'time sheet');

  // suppliers
  await page.getByRole('link', { name: 'Suppliers' }).click();
  await page.getByRole('button', { name: 'New supplier' }).first().click();
  const sup = page.getByRole('dialog', { name: 'New supplier' });
  await sup.getByLabel('Supplier name *').fill('Staples Canada');
  await sup.getByRole('button', { name: 'Create supplier' }).click();
  await expect(page.getByRole('cell', { name: 'Staples Canada', exact: true })).toBeVisible();

  // documents: upload, preview, tag, filter
  await page.getByRole('link', { name: 'Documents' }).click();
  await page.getByRole('button', { name: 'Upload a document' }).first().click();
  const up = page.getByRole('dialog', { name: 'Upload a document' });
  await up
    .getByLabel('File *')
    .setInputFiles({ name: 'statement-of-work.pdf', mimeType: 'application/pdf', buffer: PDF });
  await up.getByLabel('Type').selectOption('contract');
  await up.getByRole('button', { name: 'Upload', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'statement-of-work.pdf', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'statement-of-work.pdf', exact: true }).click();
  const doc = page.getByRole('dialog', { name: 'statement-of-work.pdf' });
  await expect(doc.locator('iframe')).toBeVisible();
  await doc.getByLabel('Tags').fill('Northwind, 2026');
  await doc.getByRole('button', { name: 'Save details' }).click();
  await expect(doc.getByLabel('Tags')).toHaveValue('2026, northwind');
  await axe(page, 'document dialog');
  // an image previews inline under the page CSP (same-origin bytes): it must really decode
  await page.keyboard.press('Escape');
  await expect(doc).toBeHidden();
  await page.getByRole('button', { name: 'Upload a document' }).first().click();
  const up2 = page.getByRole('dialog', { name: 'Upload a document' });
  await up2
    .getByLabel('File *')
    .setInputFiles({ name: 'receipt.png', mimeType: 'image/png', buffer: PNG });
  await up2.getByRole('button', { name: 'Upload', exact: true }).click();
  await page.getByRole('button', { name: 'receipt.png', exact: true }).click();
  const img = page
    .getByRole('dialog', { name: 'receipt.png' })
    .getByRole('img', { name: 'Preview of receipt.png' });
  await expect(img).toBeVisible();
  await expect
    .poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth))
    .toBe(1);
  expect(cspErrors, cspErrors.join('\n')).toEqual([]);
  await page.keyboard.press('Escape');
  await page.getByLabel('Tag', { exact: true }).fill('northwind');
  await expect(
    page.getByRole('button', { name: 'statement-of-work.pdf', exact: true }),
  ).toBeVisible();
  await page.getByLabel('Tag', { exact: true }).fill('nothing-here');
  await expect(page.getByText('No documents match')).toBeVisible();

  // the dashboard no longer asks for the steps that are done; settings pages render with the saved data
  await page.goto('/settings/corporation');
  await expect(page.getByLabel('City')).toHaveValue('Toronto');
  await expect(page.getByText('Registered: 123456789RT0001')).toBeVisible();
  await page.goto('/settings/shareholders');
  await expect(page.getByRole('heading', { name: 'Flo Contractor' })).toBeVisible();
});
