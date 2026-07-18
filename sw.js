/* sw.js — offline-first service worker for Hanzi Studio.
   - Precache: app shell (relative paths => works on GitHub Pages subpaths)
   - Runtime cache: hanzi-writer stroke data (cdn.jsdelivr.net) + Google Fonts
   Any character practiced once is available offline forever. */

const VERSION = 'hs-v1.0.0';
const SHELL_CACHE = `${VERSION}-shell`;
const DATA_CACHE = `${VERSION}-chardata`;
const FONT_CACHE = `${VERSION}-fonts`;

const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/app.css',
  './vendor/hanzi-writer.min.js',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-512-maskable.png',
  './js/app.js', './js/db.js', './js/util.js', './js/engine.js',
  './js/charts.js', './js/importexport.js',
  './js/views/dashboard.js', './js/views/library.js', './js/views/editor.js',
  './js/views/collections.js', './js/views/practice.js', './js/views/teacher.js',
  './js/views/stats.js', './js/views/history.js', './js/views/settings.js',
  './js/views/trash.js',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL_CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => !k.startsWith(VERSION)).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;

  // 1. Character stroke data — cache-first, cache forever once seen
  if (url.hostname === 'cdn.jsdelivr.net') {
    e.respondWith(cacheFirst(e.request, DATA_CACHE));
    return;
  }
  // 2. Web fonts — cache-first
  if (url.hostname.includes('fonts.googleapis.com') || url.hostname.includes('fonts.gstatic.com')) {
    e.respondWith(cacheFirst(e.request, FONT_CACHE));
    return;
  }
  // 3. Same-origin shell — cache-first with background refresh, offline navigation fallback
  if (url.origin === location.origin) {
    e.respondWith((async () => {
      const cached = await caches.match(e.request);
      const network = fetch(e.request).then(async res => {
        if (res.ok) (await caches.open(SHELL_CACHE)).put(e.request, res.clone());
        return res;
      }).catch(() => null);
      if (cached) { network.catch(() => {}); return cached; }
      const res = await network;
      if (res) return res;
      if (e.request.mode === 'navigate') return caches.match('./index.html');
      return Response.error();
    })());
  }
});

async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request);
  if (hit) return hit;
  try {
    const res = await fetch(request);
    if (res.ok || res.type === 'opaque') cache.put(request, res.clone());
    return res;
  } catch {
    return new Response('', { status: 504, statusText: 'offline' });
  }
}
