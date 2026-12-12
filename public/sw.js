const CACHE = 'vgrand-cache-v4';
const scope = self.registration.scope;

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if ((key.startsWith('mini-world-') || key.startsWith('vgrand-cache-')) && key !== CACHE) {
          await caches.delete(key);
        }
      }
      await self.clients.claim();
    })()
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || !req.url.startsWith(scope) || req.headers.has('range')) return;

  const url = new URL(req.url);
  // Never cache dynamic multiplayer API, health checks, or Colyseus matchmaking endpoints
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/matchmake/') ||
    url.pathname === '/health'
  ) {
    return;
  }

  // Hashed static bundles & 3D assets: cache-first for fast repeat loads on low-end devices
  const isImmutableAsset =
    url.pathname.includes('/assets/') ||
    url.pathname.endsWith('.glb') ||
    url.pathname.endsWith('.wasm') ||
    url.pathname.endsWith('.png') ||
    url.pathname.endsWith('.webp');

  if (isImmutableAsset) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE);
        const cached = await cache.match(req);
        if (cached) return cached;
        const response = await fetch(req);
        if (response.ok && response.status === 200) {
          await cache.put(req, response.clone()).catch(() => {});
        }
        return response;
      })()
    );
    return;
  }

  // App shell / HTML navigation: network-first so protocol/world updates never serve stale HTML
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      try {
        const response = await fetch(req);
        if (response.ok && response.status === 200) {
          await cache.put(req, response.clone()).catch(() => {});
        }
        return response;
      } catch (error) {
        const cached = await cache.match(req);
        if (cached) return cached;
        if (req.mode === 'navigate') {
          const home = await cache.match(scope);
          if (home) return home;
        }
        throw error;
      }
    })()
  );
});