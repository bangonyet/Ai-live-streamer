const CACHE_NAME = 'ai-live-pwa-v10';
const APP_SHELL = [
  '/',
  '/manifest.json',
  '/logo.jpg',
  '/image_c137522e.jpg',
  '/USaMa.mp4',
  '/avatar-studio.js',
  '/studio-hologram.js',
  '/studio-extras.js',
  '/studio-decor.js',
  '/niche-edukasi.js',
  '/niche-hiburan.js',
  '/niche-jualan.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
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
  const request = event.request;
  const url = new URL(request.url);

  if (url.origin !== self.location.origin || request.method !== 'GET') return;

  if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
    event.respondWith(fetch(event.request, { cache: 'no-store' }));
    return;
  }

  const shouldCache = ['document', 'script', 'style', 'image', 'font']
    .includes(request.destination);
  const networkResponse = fetch(request);
  event.respondWith(
    networkResponse.catch(() => caches.match(request))
  );

  if (shouldCache) {
    event.waitUntil(
      networkResponse.then((response) => {
        if (!response.ok) return;
        return caches.open(CACHE_NAME)
          .then((cache) => cache.put(request, response.clone()));
      }).catch((error) => console.warn('Service worker cache update failed:', error))
    );
  }
});
