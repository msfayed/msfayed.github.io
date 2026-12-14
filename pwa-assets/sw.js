// A robust service worker for PWA functionality

const CACHE_NAME = 'web-tools-pwa-v5';
const TOOL_PAGES = [
  '/tools/base64.html',
  '/tools/ev-charging-calculator.html', 
  '/tools/jwt-assertion-generator.html',
  '/tools/lorem-ipsum.html',
  '/tools/name-wheel.html'
];

// Pre-cache all tool pages and their dependencies at install time
const ASSETS_TO_CACHE = [
  '/',
  '/tools/index.html',
  ...TOOL_PAGES
];

self.addEventListener('install', (event) => {
  console.log('Service worker installing...');
  
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => {
        console.log('Caching all tool assets');
        return cache.addAll(ASSETS_TO_CACHE);
      })
      .catch(error => {
        console.error('Cache installation failed:', error);
        // Continue even if caching fails, we want the service worker to be registered
      })
  );
});

// Main fetch handler for all requests
self.addEventListener('fetch', (event) => {
  // Only handle same-origin requests  
  if (event.request.url.startsWith(self.location.origin)) {
    const urlPath = new URL(event.request.url).pathname;
    
    // For tool pages, serve from cache when possible 
    if (TOOL_PAGES.includes(urlPath)) {
      event.respondWith(
        caches.match(event.request)
          .then((response) => {
            return response || fetch(event.request);
          })
          .catch(error => {
            console.error('Fetch error for tool page:', error);
            // Return cached version or fallback to index
            return caches.match('/tools/index.html');
          })
      );
    } else if (urlPath === '/tools/index.html') {
      // For main index, prefer cache with network fallback 
      event.respondWith(
        caches.match(event.request)
          .then((response) => {
            return response || fetch(event.request);
          })
          .catch(error => {
            console.error('Fetch error for index:', error);
            return caches.match('/tools/index.html');
          })
      );
    } else {
      // For other pages (like static resources), use cache-first approach
      event.respondWith(
        caches.match(event.request)
          .then((response) => {
            if (response) {
              return response;
            }
            return fetch(event.request);
          })
          .catch(error => {
            console.error('Fetch error for asset:', error);
            // Return from cache or let it fail
            return caches.match('/tools/index.html');
          })
      );
    }
  } else {
    // For non-same-origin requests, just fetch normally
    event.respondWith(fetch(event.request));
  }
});

self.addEventListener('activate', (event) => {
  console.log('Service worker activating...');
  
  const cacheWhitelist = [CACHE_NAME];
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((cacheName) => {
          if (cacheWhitelist.indexOf(cacheName) === -1) {
            console.log('Deleting old cache:', cacheName);
            return caches.delete(cacheName);
          }
        })
      );
    })
  );
});