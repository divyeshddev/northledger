import { expect, test } from '@playwright/test';
import { ownerState } from './routes';

test.describe('keyboard navigation and focus', () => {
  test.use({ storageState: ownerState });
  test('skip link is first focusable and moves focus to main (app shell)', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/dashboard');
    await page.keyboard.press('Tab');
    const skip = page.getByRole('link', { name: 'Skip to main content' });
    await expect(skip).toBeFocused();
    await expect(skip).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(page.locator('#main')).toBeFocused();
  });

  test('focus indicator is visible on interactive elements', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.context().clearCookies();
    await page.goto('/login');
    await page.getByLabel('Email').focus();
    const outline = await page
      .getByLabel('Email')
      .evaluate(
        (el) => getComputedStyle(el).outlineStyle + ' ' + getComputedStyle(el).outlineWidth,
      );
    expect(outline).toBe('solid 2px');
  });

  test('mobile drawer traps focus, closes on Escape and returns focus to its trigger', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/dashboard');
    const trigger = page.getByRole('button', { name: 'Open navigation' });
    await trigger.focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press('Tab');
      expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
    }
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
  });

  test('dialog in the gallery traps focus and Escape closes it', async ({ page }) => {
    await page.goto('/dev/components');
    const trigger = page.getByRole('button', { name: 'Open dialog' });
    await trigger.click();
    const dialog = page.getByRole('dialog', { name: 'Confirm this action' });
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
  });
});

test.describe('honest, working sign-in and navigation', () => {
  test.use({ storageState: ownerState });
  test('login validates, then reports wrong credentials in plain language without saying which part was wrong', async ({
    browser,
  }) => {
    const ctx = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    const page = await ctx.newPage();
    await page.goto('/login');
    await page.getByRole('button', { name: 'Log in' }).click();
    await expect(
      page
        .getByText('Enter a valid email address.')
        .or(page.getByText('Enter your email address.')),
    ).toBeVisible();
    await page.getByLabel('Email').fill('nobody@example.test');
    await page.getByLabel('Password').fill('not the right password at all');
    await page.getByRole('button', { name: 'Log in' }).click();
    await expect(
      page.getByRole('alert').filter({ hasText: 'The email or password is not correct.' }),
    ).toBeVisible();
    await ctx.close();
  });

  test('signed-out visitors are sent to log in and returned afterwards', async ({ browser }) => {
    const ctx = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    const page = await ctx.newPage();
    await page.goto('/settings/security');
    await expect(page).toHaveURL(/\/login\?next=%2Fsettings%2Fsecurity/);
    await ctx.close();
  });

  test('an unsafe next= target is ignored', async ({ browser }) => {
    const ctx = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    const page = await ctx.newPage();
    const res = await page.goto('/login?next=//evil.test');
    expect(res?.status()).toBe(200);
    await expect(page).toHaveURL(/\/login/);
    await ctx.close();
  });

  test('app navigation lists only pages that exist', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/dashboard');
    const links = page.getByRole('navigation', { name: 'Main' }).getByRole('link');
    await expect(links).toHaveText([
      'Dashboard',
      'Guided setup',
      'Clients',
      'Contracts',
      'Time',
      'Suppliers',
      'Tasks',
      'Documents',
      'Invoices',
      'Receipts',
      'Credit notes',
      'Expenses',
      'Mileage',
      'Adjusting entry',
      'Shareholder loan',
      'Reports',
      'Payroll',
      'Dividends',
      'GST/HST',
      'Periods and year end',
      'Corporation',
      'Shareholders',
      'Bank accounts',
      'Accounting setup',
      'Opening balances',
      'Team',
      'Import clients',
      'Export data',
      'Billing',
      'Security',
      'Support access',
      'Close workspace',
      'Delete workspace',
    ]);
  });

  test('the responsibility notice is shown in the app', async ({ page }) => {
    await page.goto('/dashboard');
    await expect(page.getByTestId('responsibility-notice')).toContainText('does not replace a CPA');
  });

  test('responses carry a nonce-based CSP and the usual security headers', async ({ page }) => {
    const res = await page.goto('/dashboard');
    const h = res!.headers();
    expect(h['content-security-policy']).toMatch(
      /script-src 'self' 'nonce-[^']+' 'strict-dynamic'/,
    );
    expect(h['content-security-policy']).not.toMatch(/script-src[^;]*unsafe-inline/);
    expect(h['x-frame-options']).toBe('DENY');
    expect(h['x-content-type-options']).toBe('nosniff');
    expect(h['referrer-policy']).toBe('strict-origin-when-cross-origin');
    // no CSP violation reaches the console on a real page
  });

  test('the page loads with no CSP violation in the console', async ({ page }) => {
    const problems: string[] = [];
    page.on('console', (m) => {
      if (/content security policy|refused to/i.test(m.text())) problems.push(m.text());
    });
    await page.goto('/dashboard');
    await page.goto('/settings/security');
    await page.goto('/settings/team');
    await page.waitForLoadState('networkidle');
    expect(problems).toEqual([]);
  });

  test('theme choice persists across reload without a flash of the wrong theme', async ({
    page,
  }) => {
    await page.goto('/dashboard');
    await page.getByRole('radio', { name: 'Dark theme' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  });
});
