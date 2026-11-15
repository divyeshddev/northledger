import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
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
    test(`data pages: axe and screenshots ${vp.name} ${theme}`, async ({ page }) => {
      test.setTimeout(240_000);
      await page.context().addCookies(seeded.cookies);
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
      const failures: string[] = [];
      for (const [name, path] of pages(seeded)) {
        await page.goto(path);
        await page.waitForLoadState('networkidle');
        await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
        await page.evaluate(() => document.fonts.ready);
        if (name === 'client-detail') {
          await page.getByRole('tab', { name: /Contacts/ }).click();
        }
        if (vp.name !== 'tablet') {
          // the embedded PDF viewer is the browser's own document, not ours (and can stall axe): the surrounding page is checked
          const r = await new AxeBuilder({ page }).withTags(TAGS).exclude('iframe').analyze();
          for (const v of r.violations)
            failures.push(
              `${name} ${vp.name} ${theme} ${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`,
            );
        }
        await page.screenshot({
          path: `test-results/screens/data-${name}__${vp.name}__${theme}.png`,
          fullPage: true,
        });
      }
      expect(failures, failures.join('\n')).toEqual([]);
    });
  }
}
