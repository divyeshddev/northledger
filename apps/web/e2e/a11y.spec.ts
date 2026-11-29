import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import {
  appRoutes,
  freshState,
  onboardingRoutes,
  ownerState,
  publicRoutes,
  stateFor,
  themes,
} from './routes';

// WCAG 2.2 A/AA rule sets. Contrast is checked in both themes on every route.
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

const groups = [
  { name: 'public', routes: publicRoutes as readonly string[], state: undefined },
  { name: 'signed in', routes: appRoutes as readonly string[], state: ownerState },
  { name: 'onboarding', routes: onboardingRoutes as readonly string[], state: freshState },
];

for (const group of groups) {
  test.describe(`axe: ${group.name} pages`, () => {
    if (group.state) test.use({ storageState: group.state });
    for (const theme of themes) {
      for (const route of group.routes) {
        test(`axe: ${route} (${theme})`, async ({ page }) => {
          await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
          await page.goto(route);
          await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
          const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
          const summary = results.violations.map(
            (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`,
          );
          expect(summary, summary.join('\n')).toEqual([]);
        });
      }
    }
  });
}

// Mobile width and open overlays (drawer, dialog, select list, date popover) in both themes.
for (const theme of themes) {
  test(`axe: mobile width, every route (${theme})`, async ({ page }) => {
    test.setTimeout(150_000); // one page at a time through every route; the route list grows with the product
    await page.setViewportSize({ width: 375, height: 812 });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
    const failures: string[] = [];
    for (const route of [...publicRoutes, ...appRoutes, ...onboardingRoutes]) {
      const state = stateFor(route);
      if (state) {
        await page.context().clearCookies();
        await page
          .context()
          .addCookies(JSON.parse((await import('node:fs')).readFileSync(state, 'utf8')).cookies);
      } else {
        await page.context().clearCookies();
      }
      await page.goto(route);
      await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
      const r = await new AxeBuilder({ page }).withTags(TAGS).analyze();
      failures.push(
        ...r.violations.map(
          (v) => `${route} ${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`,
        ),
      );
    }
    expect(failures, failures.join('\n')).toEqual([]);
  });

  test(`axe: open overlays (${theme})`, async ({ page, context }) => {
    await context.addCookies(
      JSON.parse((await import('node:fs')).readFileSync(ownerState, 'utf8')).cookies,
    );
    await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
    const check = async (label: string, disable: string[] = []) => {
      const r = await new AxeBuilder({ page }).withTags(TAGS).disableRules(disable).analyze();
      const summary = r.violations.map(
        (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`,
      );
      expect(summary, `${label}\n${summary.join('\n')}`).toEqual([]);
    };
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/dashboard');
    await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
    await page.getByRole('button', { name: 'Open navigation' }).click();
    await check('app drawer');
    await page.keyboard.press('Escape');

    await page.goto('/');
    await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
    await page.getByRole('button', { name: 'Open menu' }).click();
    await check('marketing drawer');

    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/dev/components');
    await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
    await page.getByRole('button', { name: 'Open dialog' }).click();
    await check('dialog');
    await page.keyboard.press('Escape');
    await page.getByRole('combobox').first().click();
    // While a Radix Select is open the page behind it is aria-hidden and focus is trapped in the list (verified by
    // tabbing 8 times: focus never left the listbox), so axe's aria-hidden-focus finding is a false positive here.
    await check('select list', ['aria-hidden-focus']);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Choose date from calendar' }).first().click();
    await check('date popover');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Show toast' }).click();
    await page.getByText('A sample toast').waitFor();
    await check('toast');
  });
}
