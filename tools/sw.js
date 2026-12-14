const CACHE_NAME = 'web-tools-pwa-v2';
const TOOL_PAGES = [
  '/tools/index.html',
  '/tools/base64.html',
  '/tools/ev-charging-calculator.html',
  '/tools/jwt-assertion-generator.html',
  '/tools/lorem-ipsum.html',
  '/tools/name-wheel.html'
];
const ASSETS_TO_CACHE = [
  ...TOOL_PAGES,
  '/tools/pwa-assets/manifest.json',
  '/tools/pwa-assets/icon-192.png',
  '/tools/pwa-assets/icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await Promise.allSettled(
      ASSETS_TO_CACHE.map(async (url) => {
        const response = await fetch(url, { cache: 'reload' });
        if (!response.ok) {
          throw new Error(`Unable to cache ${url}: ${response.status}`);
        }
        await cache.put(url, response);
      })
    );
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const cacheNames = await caches.keys();
    await Promise.all(
      cacheNames
        .filter((cacheName) => cacheName !== CACHE_NAME)
        .map((cacheName) => caches.delete(cacheName))
    );
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (!url.pathname.startsWith('/tools/')) return;

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const networkResponse = await fetch(request);
        if (networkResponse.ok) {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(request, networkResponse.clone());
        }
        return networkResponse;
      } catch (_error) {
        const cachedResponse = await caches.match(request);
        if (cachedResponse) return cachedResponse;
        return (await caches.match('/tools/index.html')) || Response.error();
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const cachedResponse = await caches.match(request);
    if (cachedResponse) return cachedResponse;

    try {
      const networkResponse = await fetch(request);
      if (networkResponse.ok) {
        const cache = await caches.open(CACHE_NAME);
        await cache.put(request, networkResponse.clone());
      }
      return networkResponse;
    } catch (_error) {
      return Response.error();
    }
  })());
});
