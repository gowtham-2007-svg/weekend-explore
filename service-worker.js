const CACHE_VERSION = 'weekend-explore-pwa-v2';
const STATIC_SHELL = [
  '/',
  '/index.html',
  '/manifest.json',
  '/styles.css',
  '/ai-agent.css',
  '/onboarding.css',
  '/reviews.css',
  '/profile.css',
  '/reviews.js',
  '/scripts.js',
  '/shortcut.js',
  '/profile.js',
  '/ai-agent.js',
  '/onboarding.js',
  '/analytics.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then((cache) =>
      Promise.allSettled(
        STATIC_SHELL.map((url) =>
          cache.add(new Request(url, { cache: 'reload' })).catch(() => null)
        )
      )
    )
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_VERSION)
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;

  // Only handle GET requests
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Never intercept cross-origin requests (Clerk auth, fonts, CDNs, Unsplash, etc.)
  if (url.origin !== self.location.origin) return;

  // Never cache backend API, auth, admin, or analytics routes
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/admin') ||
    url.pathname.startsWith('/reset')
  ) {
    return;
  }

  // Stale-While-Revalidate for versioned CSS & JS (instant 0ms repeat loads)
  if (/\.(css|js)$/i.test(url.pathname) && url.search.includes('v=')) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const networkFetch = fetch(request)
          .then((response) => {
            if (response && response.ok && response.type === 'basic') {
              const copy = response.clone();
              caches.open(CACHE_VERSION).then((cache) => cache.put(request, copy)).catch(() => {});
            }
            return response;
          })
          .catch(() => cached || Response.error());
        return cached || networkFetch;
      })
    );
    return;
  }

  // Network-first for HTML, unversioned CSS/JS, and manifest so updates arrive promptly
  if (
    request.mode === 'navigate' ||
    /\.(html|css|js|json)(\?.*)?$/i.test(url.pathname + url.search) ||
    url.pathname === '/'
  ) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok && response.type === 'basic') {
            const copy = response.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put(request, copy)).catch(() => {});
          }
          return response;
        })
        .catch(() =>
          caches.match(request).then((cached) => {
            if (cached) return cached;
            if (request.mode === 'navigate') {
              return caches.match('/index.html');
            }
            return Response.error();
          })
        )
    );
    return;
  }

  // Cache-first for same-origin static media (images, icons)
  if (/\.(png|jpg|jpeg|gif|svg|webp|ico)$/i.test(url.pathname)) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response && response.ok && response.type === 'basic') {
            const copy = response.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put(request, copy)).catch(() => {});
          }
          return response;
        });
      })
    );
  }
});
