import { test } from '@playwright/test';
import { routes, themes, viewports } from './routes';

// Visual QA matrix (DESIGN-SYSTEM §7). Screenshots land in test-results/screens for human review; they are not
// compared against baselines because no design has been approved yet.
for (const theme of themes) {
  for (const vp of viewports) {
    for (const route of routes) {
      test(`screenshot ${route} ${vp.name} ${theme}`, async ({ page }) => {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
        await page.goto(route);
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
