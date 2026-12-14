// A simple service worker for PWA functionality

const CACHE_NAME = 'web-tools-pwa-v1';
const ASSETS_TO_CACHE = [
  '/',
  '/tools/index.html',
  '/tools/base64.html',
  '/tools/ev-charging-calculator.html',
  '/tools/jwt-assertion-generator.html',
  '/tools/lorem-ipsum.html',
  '/tools/name-wheel.html'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(ASSETS_TO_CACHE))
  );
});

self.addEventListener('fetch', (event) => {
  event.respondWith(
    caches.match(event.request)
      .then((response) => {
        return response || fetch(event.request);
      })
  );
});