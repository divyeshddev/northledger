import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { routes, themes } from './routes';

// WCAG 2.2 A/AA rule sets. Contrast is checked in both themes on every route.
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

for (const theme of themes) {
  for (const route of routes) {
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
