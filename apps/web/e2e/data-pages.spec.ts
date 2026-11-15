import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { seedBusiness, type Seeded } from './seed';
import { themes, viewports } from './routes';

/**
 * Pages WITH content (the other specs see an empty corporation): axe in both themes at desktop and mobile width, and the
 * screenshot matrix of the Phase 3 exit criteria (three widths, both themes) into test-results/screens/data-*.png.
 */
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
// one worker, one seed: the pages share the seeded corporation
test.describe.configure({ mode: 'serial' });
let seeded: Seeded;
test.beforeAll(async () => {
  test.setTimeout(120_000);
  seeded = await seedBusiness('data-pages');
});
test.use({ storageState: { cookies: [], origins: [] } });

const pages = (s: Seeded) =>
  [
    ['dashboard', '/dashboard'],
    ['clients', '/clients'],
    ['client-detail', `/clients/${s.clientId}`],
    ['contracts', '/contracts'],
    ['contract-detail', `/contracts/${s.contractId}`],
    ['time', '/time'],
    ['suppliers', '/suppliers'],
    ['documents', '/documents'],
    ['document-open', `/documents?doc=${s.documentId}`],
    ['corporation', '/settings/corporation'],
    ['shareholders', '/settings/shareholders'],
    ['bank-accounts', '/settings/bank-accounts'],
    ['opening-balances', '/settings/opening-balances'],
    ['setup-business', '/setup?step=2'],
    ['setup-finance', '/setup?step=3'],
    ['setup-start', '/setup?step=4'],
    ['setup-done', '/setup?step=5'],
  ] as const;

for (const theme of themes) {
  for (const vp of viewports) {
    const goTo = async (page: Page, path: string, name: string) => {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
      await page.evaluate(() => document.fonts.ready);
      if (name === 'client-detail') await page.getByRole('tab', { name: /Contacts/ }).click();
    };
    if (vp.name !== 'tablet') {
      // runs in CI (the title has no "screenshot")
      test(`data pages: axe ${vp.name} ${theme}`, async ({ page }) => {
        test.setTimeout(240_000);
        await page.context().addCookies(seeded.cookies);
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
        const failures: string[] = [];
        for (const [name, path] of pages(seeded)) {
          await goTo(page, path, name);
          // the embedded PDF viewer is the browser's own document, not ours (and can stall axe): the surrounding page is checked
          const r = await new AxeBuilder({ page }).withTags(TAGS).exclude('iframe').analyze();
          for (const v of r.violations)
            failures.push(
              `${name} ${vp.name} ${theme} ${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`,
            );
        }
        expect(failures, failures.join('\n')).toEqual([]);
      });
    }
    test(`screenshot data pages ${vp.name} ${theme}`, async ({ page }) => {
      test.setTimeout(240_000);
      await page.context().addCookies(seeded.cookies);
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
      for (const [name, path] of pages(seeded)) {
        await goTo(page, path, name);
        await page.screenshot({
          path: `test-results/screens/data-${name}__${vp.name}__${theme}.png`,
          fullPage: true,
        });
      }
    });
  }
}

// Error states and role views (exit criteria: loading, empty and error states; the pages as other roles see them).
test.describe('error states', () => {
  test('an unknown client shows a plain error with a retry; a failed save explains itself', async ({
    page,
  }) => {
    await page.context().addCookies(seeded.cookies);
    await page.goto('/clients/00000000-0000-4000-8000-000000000000');
    await expect(page.getByRole('alert').filter({ hasText: 'Not found' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
    // a duplicate contract number is refused with a sentence, and the dialog stays open with the input kept
    await page.goto('/contracts?new=1');
    const dlg = page.getByRole('dialog', { name: 'New contract' });
    await dlg.getByLabel('Client *').selectOption({ label: 'Northwind Traders' });
    await dlg.getByLabel('Contract number *').fill('C-0001');
    await dlg.getByLabel('Title *').fill('Duplicate number');
    await dlg.getByLabel('Hourly rate *').fill('100');
    await dlg.getByRole('button', { name: 'Create contract' }).click();
    await expect(dlg.getByRole('alert')).toContainText('already exists');
    await expect(dlg.getByLabel('Title *')).toHaveValue('Duplicate number');
    // a rule from the shared schema appears on its field
    await dlg.getByLabel('Contract number *').fill('C-9000');
    await dlg.getByLabel('Hourly rate *').fill('100.999');
    await dlg.getByRole('button', { name: 'Create contract' }).click();
    await expect(dlg.locator('#f-hourlyRate-error')).toContainText('at most two decimal places');
  });
});

for (const role of ['viewer', 'bookkeeper'] as const) {
  test(`pages as a ${role}: they load, read-only controls are absent, and axe is clean`, async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await page.context().addCookies(seeded[role]);
    const errors: string[] = [];
    for (const [name, path] of pages(seeded)) {
      if (name === 'dashboard' || name.startsWith('setup') || name === 'document-open') continue;
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      // shareholders, opening balances and bank accounts show an explanation (not an error) to roles without access
      const alerts = (await page.getByRole('alert').allTextContents()).filter(
        (t) => t.trim() !== '',
      );
      if (alerts.length > 0) errors.push(`${name}: ${alerts.join(' | ')}`);
      const r = await new AxeBuilder({ page }).withTags(TAGS).exclude('iframe').analyze();
      for (const v of r.violations) errors.push(`${name} axe ${v.id}`);
    }
    expect(errors, errors.join('\n')).toEqual([]);
    await page.goto('/clients');
    await expect(page.getByRole('link', { name: 'Northwind Traders' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'New client' })).toHaveCount(
      role === 'bookkeeper' ? 1 : 0,
    );
    await page.goto('/contracts');
    await expect(page.getByRole('button', { name: 'New contract' })).toHaveCount(0);
    await page.goto('/time');
    await expect(page.getByLabel(/^Hours on /).first()).toHaveJSProperty(
      'readOnly',
      role === 'viewer',
    );
    await page.goto('/documents');
    await expect(page.getByRole('button', { name: 'Upload a document' })).toHaveCount(
      role === 'viewer' ? 0 : 1,
    );
    await page.goto('/settings/shareholders');
    await expect(page.getByText('visible to Owners, Admins and Accountants')).toBeVisible();
  });
}

// Open forms at the three widths (the dialogs are where most of the typing happens).
for (const vp of viewports) {
  test(`open forms ${vp.name}`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.context().addCookies(seeded.cookies);
    await page.setViewportSize({ width: vp.width, height: vp.height });
    const shot = (n: string) =>
      page.screenshot({ path: `test-results/screens/form-${n}__${vp.name}__light.png` });
    await page.goto('/clients');
    await page.getByRole('button', { name: 'New client' }).first().click();
    await shot('client');
    await page.keyboard.press('Escape');
    await page.goto('/contracts?new=1');
    await page.getByRole('dialog', { name: 'New contract' }).waitFor();
    await shot('contract');
    await page.goto('/documents');
    await page.getByRole('button', { name: 'Upload a document' }).first().click();
    await shot('upload');
    await page.goto('/time');
    await page
      .getByLabel(/^Hours on /)
      .locator('visible=true')
      .first()
      .waitFor();
    await shot('time');
  });
}
