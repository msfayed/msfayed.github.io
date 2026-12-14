// A robust service worker for PWA functionality

const CACHE_NAME = 'web-tools-pwa-v3';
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
      .catch(error => console.error('Cache installation failed:', error))
  );
});

// Cache all tool pages for offline access
const TOOL_PAGES = [
  '/tools/base64.html',
  '/tools/ev-charging-calculator.html', 
  '/tools/jwt-assertion-generator.html',
  '/tools/lorem-ipsum.html',
  '/tools/name-wheel.html'
];

self.addEventListener('fetch', (event) => {
  // Only handle same-origin requests
  if (event.request.url.startsWith(self.location.origin)) {
    // Check if this is a tool page that should be cached offline
    const urlPath = new URL(event.request.url).pathname;
    
    // Cache all tool pages with their specific resources 
    if (TOOL_PAGES.includes(urlPath)) {
      event.respondWith(
        caches.match(event.request)
          .then((response) => {
            return response || fetch(event.request);
          })
          .catch(error => {
            console.error('Fetch error:', error);
            // Return cached version or fallback
            return caches.match('/tools/index.html');
          })
      );
    } else {
      // Handle other pages normally
      event.respondWith(
        caches.match(event.request)
          .then((response) => {
            return response || fetch(event.request);
          })
          .catch(error => {
            console.error('Fetch error:', error);
            return caches.match('/tools/index.html');
          })
      );
    }
  } else {
    // For non-same-origin, just fetch normally
    event.respondWith(fetch(event.request));
  }
});

self.addEventListener('activate', (event) => {
  const cacheWhitelist = [CACHE_NAME];
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((cacheName) => {
          if (cacheWhitelist.indexOf(cacheName) === -1) {
            return caches.delete(cacheName);
          }
        })
      );
    })
  );
});