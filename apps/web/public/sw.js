/* NorthLedger service worker. Scope: the application shell and static assets ONLY.
 * It never caches an API response, a page's HTML or anything from Supabase, so financial data is never stored by it.
 * Signing out (a request to /auth/logout) and a CLEAR_CACHES message both delete every cache it owns. */
const CACHE = 'nl-shell-v1';
const SHELL = [
  '/offline.html',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/apple-touch-icon.png',
];

async function precache() {
  const c = await caches.open(CACHE);
  await c.addAll(SHELL);
}

/** Deletes every cache this worker owns, then restores the static shell (no user data) so the offline page still works. */
async function clearAll() {
  const names = await caches.keys();
  await Promise.all(names.filter((n) => n.startsWith('nl-')).map((n) => caches.delete(n)));
  await precache().catch(() => {});
}

self.addEventListener('install', (event) => {
  event.waitUntil(precache().then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(
          names.filter((n) => n.startsWith('nl-') && n !== CACHE).map((n) => caches.delete(n)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'CLEAR_CACHES') event.waitUntil(clearAll());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname === '/auth/logout') {
    event.waitUntil(clearAll());
    return; // let the network handle the sign-out itself
  }
  if (req.method !== 'GET') return;

  // Immutable build assets and icons: cache first.
  if (url.pathname.startsWith('/_next/static/') || url.pathname.startsWith('/icons/')) {
    event.respondWith(
      caches.open(CACHE).then(async (cache) => {
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok) cache.put(req, res.clone());
        return res;
      }),
    );
    return;
  }

  // Page navigations: always the network. Only when it fails, show the offline page (never stale financial pages).
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).catch(async () => (await caches.match('/offline.html')) || Response.error()),
    );
  }
  // Everything else (/api, Supabase, data) is not intercepted.
});
