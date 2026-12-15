const CACHE_PREFIX = `grade6-math:${encodeURIComponent(self.registration.scope)}:`;
const CACHE_NAME = `${CACHE_PREFIX}v1`;
const PAGES = ['index.html', 'equations.html', 'MultiplicationDivision.html'];
const ASSETS = [
  ...PAGES,
  'pwa-assets/manifest.json',
  'pwa-assets/apple-touch-icon.png',
  'pwa-assets/icon-192.png',
  'pwa-assets/icon-512.png',
  'pwa-assets/fonts.css',
  'pwa-assets/dm-sans-latin.woff2',
  'pwa-assets/dm-sans-latin-ext.woff2',
  'pwa-assets/dm-sans-latin-italic.woff2',
  'pwa-assets/dm-sans-latin-ext-italic.woff2',
  'pwa-assets/lucide.min.js',
  'pwa.js'
];
const assetUrls = new Set(ASSETS.map((path) => new URL(path, self.registration.scope).href));
const pageUrls = new Set(PAGES.map((path) => new URL(path, self.registration.scope).href));

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    try {
      const cache = await caches.open(CACHE_NAME);
      await cache.addAll([...assetUrls].map((url) => new Request(url, { cache: 'reload' })));
    } catch (error) {
      console.error('Grade 6 offline download failed:', error);
      throw error;
    }
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names
      .filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME)
      .map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (request.mode === 'navigate') {
    url.search = '';
    url.hash = '';
    if (url.href === self.registration.scope) {
      url.href = new URL('index.html', self.registration.scope).href;
    }
    if (!pageUrls.has(url.href)) return;
  } else if (!assetUrls.has(url.href)) {
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    return (await cache.match(url.href)) || fetch(request);
  })());
});
