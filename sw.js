const CACHE_NAME = 'ai-live-pwa-v5';

self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key.startsWith('ai-live-pwa-') && key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (url.origin === self.location.origin &&
      (url.pathname === '/api' || url.pathname.startsWith('/api/'))) {
    event.respondWith(fetch(event.request, { cache: 'no-store' }));
    return;
  }

  if (event.request.method !== 'GET') return;
  const networkResponse = fetch(event.request);
  event.respondWith(
    networkResponse.catch(() => caches.match(event.request))
  );
  if (url.origin === self.location.origin) {
    event.waitUntil(
      networkResponse.then((response) => {
        if (!response.ok) return;
        return caches.open(CACHE_NAME)
          .then((cache) => cache.put(event.request, response.clone()));
      }).catch((error) => console.warn('Service worker cache update failed:', error))
    );
  }
});
