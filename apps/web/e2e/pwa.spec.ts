import { expect, test } from '@playwright/test';

// Phase 8: installability and offline behaviour, against the production build (the service worker registers only in production).
test.describe('PWA: manifest, icons, service worker', () => {
  test('the manifest is installable and its icons exist', async ({ request, page }) => {
    await page.goto('/login');
    const href = await page.locator('link[rel="manifest"]').getAttribute('href');
    expect(href).toBeTruthy();
    const res = await request.get(href!);
    expect(res.ok()).toBe(true);
    const m = await res.json();
    expect(m).toMatchObject({ display: 'standalone', start_url: '/dashboard', scope: '/' });
    expect(m.name).toBeTruthy();
    const sizes = m.icons.map(
      (i: { sizes: string; purpose?: string }) => `${i.sizes}:${i.purpose}`,
    );
    expect(sizes).toEqual(
      expect.arrayContaining(['192x192:any', '512x512:any', '512x512:maskable']),
    );
    for (const icon of m.icons) expect((await request.get(icon.src)).ok(), icon.src).toBe(true);
  });

  test('the service worker is served uncached with a JavaScript type, and the offline page exists', async ({
    request,
  }) => {
    const sw = await request.get('/sw.js');
    expect(sw.status()).toBe(200);
    expect(sw.headers()['content-type']).toContain('javascript');
    expect(sw.headers()['cache-control']).toContain('no-cache');
    expect((await request.get('/offline.html')).status()).toBe(200);
  });

  test('registers, caches only the shell, shows the offline page without a connection', async ({
    page,
    context,
  }) => {
    await page.goto('/login');
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await expect
      .poll(() => page.evaluate(async () => (await caches.keys()).includes('nl-shell-v1')))
      .toBe(true);
    const cached = await page.evaluate(async () =>
      (await (await caches.open('nl-shell-v1')).keys()).map((r) => new URL(r.url).pathname),
    );
    expect(cached).toContain('/offline.html');
    expect(cached.some((p) => p.startsWith('/api/'))).toBe(false); // never an API response
    await page.reload(); // let the worker take control
    await context.setOffline(true);
    await page.goto('/pricing').catch(() => undefined);
    await expect(page.getByRole('heading', { name: 'You are offline' })).toBeVisible();
    await context.setOffline(false);
  });

  test('a phone-width page does not scroll sideways', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    for (const path of ['/login', '/pricing', '/features']) {
      await page.goto(path);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, path).toBeLessThanOrEqual(0);
    }
  });
});
