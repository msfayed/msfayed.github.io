// A robust service worker for PWA functionality

const CACHE_NAME = 'web-tools-pwa-v4';
const TOOL_PAGES = [
  '/tools/base64.html',
  '/tools/ev-charging-calculator.html', 
  '/tools/jwt-assertion-generator.html',
  '/tools/lorem-ipsum.html',
  '/tools/name-wheel.html'
];

// Pre-cache all tool pages and their dependencies
const ASSETS_TO_CACHE = [
  '/',
  '/tools/index.html',
  ...TOOL_PAGES
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(ASSETS_TO_CACHE))
      .catch(error => console.error('Cache installation failed:', error))
  );
});

// Cache all tool pages and their assets for offline access
self.addEventListener('fetch', (event) => {
  // Only handle same-origin requests  
  if (event.request.url.startsWith(self.location.origin)) {
    const urlPath = new URL(event.request.url).pathname;
    
    // For tool pages, cache them properly on first fetch 
    if (TOOL_PAGES.includes(urlPath)) {
      event.respondWith(
        caches.match(event.request)
          .then((response) => {
            return response || fetch(event.request);
          })
          .catch(error => {
            console.error('Fetch error:', error);
            // Return cached version or fallback to index
            return caches.match('/tools/index.html');
          })
      );
    } else {
      // Handle main pages normally - serve from cache when possible
      event.respondWith(
        caches.match(event.request)
          .then((response) => {
            if (response) {
              return response;
            }
            return fetch(event.request);
          })
          .catch(error => {
            console.error('Fetch error:', error);
            // For main pages, fallback to index.html for offline access
            if (urlPath === '/tools/index.html') {
              return caches.match('/tools/index.html');
            }
            return caches.match('/tools/index.html'); // default fallback
          })
      );
    }
  } else {
    // For non-same-origin requests, just fetch normally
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