const CACHE_NAME = 'web-tools-pwa-v5';
const TOOL_PAGES = [
  '/tools/index.html',
  '/tools/base64.html',
  '/tools/ev-charging-calculator.html',
  '/tools/jwt-assertion-generator.html',
  '/tools/lorem-ipsum.html',
  '/tools/name-wheel.html',
  '/tools/pharmacy-scheduler.html'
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
    try {
      await cache.addAll(ASSETS_TO_CACHE.map((url) => new Request(url, { cache: 'reload' })));
    } catch (error) {
      console.error('Offline installation failed; all tools must be downloaded before activation:', error);
      throw error;
    }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const cacheNames = await caches.keys();
    await Promise.all(
      cacheNames
        .filter((cacheName) => cacheName.startsWith('web-tools-pwa-') && cacheName !== CACHE_NAME)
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
  const assetPath = url.pathname === '/tools/' ? '/tools/index.html' : url.pathname;
  if (!ASSETS_TO_CACHE.includes(assetPath)) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cachedResponse = await cache.match(assetPath);
    if (cachedResponse) return cachedResponse;

    return fetch(request);
  })());
});
