const CACHE_SHELL = 'vibrun-shell-v4';
const CACHE_TILES = 'vibrun-tiles-v1';

const APP_SHELL = [
  './',
  './index.html',
  './styles.css',
  './manifest.webmanifest',
  './icons/vibrun-icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './js/core-engine.mjs',
  './js/wearable.mjs',
  './js/cap-ble-bundle.mjs',
  './js/install.mjs',
  './js/db.mjs',
  './js/map3d.mjs',
  './js/camera.mjs',
  './js/app.mjs',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_SHELL).then(async (cache) => {
      for (const url of APP_SHELL) {
        try {
          await cache.add(url);
        } catch (_err) {
          // Ignore transient install miss
        }
      }
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== CACHE_SHELL && k !== CACHE_TILES)
          .map((k) => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Never cache local mutation or health/LAN info endpoints
  if (url.origin === self.location.origin && (url.pathname.includes('/v1/') || url.pathname.includes('/api/'))) {
    event.respondWith(
      fetch(req).catch(() =>
        new Response(JSON.stringify({ offline: true }), {
          status: 503,
          headers: { 'Content-Type': 'application/json' },
        })
      )
    );
    return;
  }

  // Cache OpenStreetMap, Terrarium DEM, and MapLibre assets cache-first for offline 3D route viewing
  const isMapAsset =
    url.hostname.includes('openstreetmap.org') ||
    url.hostname.includes('elevation-tiles-prod') ||
    url.hostname.includes('unpkg.com') ||
    url.hostname.includes('fonts.googleapis.com') ||
    url.hostname.includes('fonts.gstatic.com');

  if (isMapAsset) {
    event.respondWith(
      caches.open(CACHE_TILES).then(async (cache) => {
        const cached = await cache.match(req);
        if (cached) return cached;
        try {
          const fresh = await fetch(req);
          if (fresh && fresh.status === 200) {
            cache.put(req, fresh.clone());
          }
          return fresh;
        } catch (_err) {
          return cached || Response.error();
        }
      })
    );
    return;
  }

  // Same-origin app shell: cache-first with background refresh
  event.respondWith(
    caches.match(req).then((cached) => {
      const fetchPromise = fetch(req)
        .then((fresh) => {
          if (fresh && fresh.status === 200 && url.origin === self.location.origin) {
            const copy = fresh.clone();
            caches.open(CACHE_SHELL).then((c) => c.put(req, copy));
          }
          return fresh;
        })
        .catch(() => cached || caches.match('./index.html'));
      return cached || fetchPromise;
    })
  );
});
