import { test } from '@playwright/test';
import { appRoutes, onboardingRoutes, publicRoutes, stateFor, themes, viewports } from './routes';
import { readFileSync } from 'node:fs';

const routes = [...publicRoutes, ...appRoutes, ...onboardingRoutes];

// Visual QA matrix (DESIGN-SYSTEM §7). Screenshots land in test-results/screens for human review; they are not
// compared against baselines because no design has been approved yet.
for (const theme of themes) {
  for (const vp of viewports) {
    for (const route of routes) {
      test(`screenshot ${route} ${vp.name} ${theme}`, async ({ page }) => {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
        const state = stateFor(route);
        if (state) await page.context().addCookies(JSON.parse(readFileSync(state, 'utf8')).cookies);
        await page.goto(route);
        // signed-in pages fetch their data after load: capture the loaded state, not "Loading…"
        await page.waitForLoadState('networkidle');
        await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
        await page.evaluate(() => document.fonts.ready);
        const name = route === '/' ? 'home' : route.slice(1).replace(/\//g, '-');
        await page.screenshot({
          path: `test-results/screens/${name}__${vp.name}__${theme}.png`,
          fullPage: true,
        });
      });
    }
  }
}

// Open and error states (DESIGN-SYSTEM §7).
for (const theme of themes) {
  test(`screenshot open states ${theme}`, async ({ page }) => {
    const shot = (name: string) =>
      page.screenshot({ path: `test-results/screens/state-${name}__${theme}.png` });
    const setup = async (url: string, width: number) => {
      await page.context().clearCookies();
      if (url === '/dashboard')
        await page
          .context()
          .addCookies(JSON.parse(readFileSync(stateFor('/dashboard')!, 'utf8')).cookies);
      await page.setViewportSize({ width, height: 812 });
      await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
      await page.goto(url);
      await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
    };
    await setup('/dashboard', 375);
    await page.getByRole('button', { name: 'Open navigation' }).click();
    await shot('app-drawer-mobile');

    await setup('/', 375);
    await page.getByRole('button', { name: 'Open menu' }).click();
    await shot('marketing-drawer-mobile');

    await setup('/register', 375);
    await page.getByRole('button', { name: 'Create account' }).click();
    await shot('register-errors-mobile');
    await page.getByLabel('Full name').fill('A Person');
    await page.getByLabel('Email', { exact: true }).fill('person@example.ca');
    await page.getByLabel('Password', { exact: true }).fill('a-long-enough-password');
    await page.getByLabel('Confirm password').fill('a-long-enough-password');
    await shot('register-filled-mobile');

    await setup('/login', 1280);
    await page.getByRole('button', { name: 'Log in' }).click();
    await shot('login-errors-desktop');

    await setup('/dev/components', 1280);
    await page.getByRole('button', { name: 'Open dialog' }).click();
    await shot('dialog');
    await page.keyboard.press('Escape');
    await page.getByRole('combobox').first().click();
    await page.getByRole('listbox').waitFor();
    await page.waitForTimeout(150);
    await shot('select');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Choose date from calendar' }).first().click();
    await shot('date-popover');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Show toast' }).click();
    await page.getByText('A sample toast').waitFor();
    await shot('toast');
  });
}
