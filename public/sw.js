const CACHE = 'mini-world-v1';
const scope = self.registration.scope;
self.addEventListener('install', event => { event.waitUntil(self.skipWaiting()); });
self.addEventListener('activate', event => { event.waitUntil((async () => { for (const key of await caches.keys()) if (key.startsWith('mini-world-') && key !== CACHE) await caches.delete(key); await self.clients.claim(); })()); });
self.addEventListener('fetch', event => {
 const req = event.request;
 if (req.method !== 'GET' || !req.url.startsWith(scope) || req.headers.has('range')) return;
 event.respondWith((async () => {
  const cache = await caches.open(CACHE);
  try {
   const response = await fetch(req);
   if (response.ok && response.status === 200) await cache.put(req, response.clone()).catch(() => {});
   return response;
  } catch (error) {
   const cached = await cache.match(req);
   if (cached) return cached;
   if (req.mode === 'navigate') { const home = await cache.match(scope); if (home) return home; }
   throw error;
  }
 })());
});