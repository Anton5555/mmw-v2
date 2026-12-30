// Service worker for the installed app (PWA / Android TWA).
//
// Deliberately small: pages are per-user and Next already caches data on the
// server, so this only serves a static offline page (and its icon) when the
// network fails. Apart from that page, it never caches HTML, RSC payloads or
// /api responses.

// Bump this whenever OFFLINE_ASSETS, or any file in it, changes.
const CACHE = 'mmw-offline-v2';
const OFFLINE_URL = '/offline.html';
const OFFLINE_ASSETS = [OFFLINE_URL, '/icons/icon-192.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) =>
        cache.addAll(
          OFFLINE_ASSETS.map((url) => new Request(url, { cache: 'reload' })),
        ),
      )
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  const isNavigation = event.request.mode === 'navigate';
  const isOfflineAsset =
    url.origin === self.location.origin &&
    OFFLINE_ASSETS.includes(url.pathname);
  if (!isNavigation && !isOfflineAsset) return;

  event.respondWith(
    fetch(event.request).catch(async () => {
      const cached = await caches.match(
        isNavigation ? OFFLINE_URL : url.pathname,
      );
      return cached ?? Response.error();
    }),
  );
});
