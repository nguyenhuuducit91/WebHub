const VERSION = '20261220152344';
const PAGES = 'webhub-pages-' + VERSION;
const ASSETS = 'webhub-assets-' + VERSION;
const PRECACHE = ["/","/offline","/us/offline","/jp/offline","/th/offline","/kr/offline","/sg/offline","/tw/offline","/id/offline","/ph/offline"];
const BASES = ["/us","/jp","/th","/kr","/sg","/tw","/id","/ph"];
// Trang offline đúng ngôn ngữ: /jp/... -> /jp/offline, còn lại -> /offline
function offlineFor(pathname) {
  const base = BASES.find((b) => pathname === b || pathname.startsWith(b + '/'));
  return (base || '') + '/offline';
}
const MAX_PAGES = 60;

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const pages = await caches.open(PAGES);
    const assets = await caches.open(ASSETS);
    for (const url of PRECACHE) {
      try {
        const res = await fetch(url, { cache: 'no-cache' });
        if (!res.ok) continue;
        await pages.put(url, res.clone());
        // Lưu luôn CSS/JS mà trang dùng để trang hiển thị đúng khi mất mạng
        const html = await res.text();
        const refs = [...new Set(html.match(/\/_astro\/[^"'\s)]+/g) || [])];
        await Promise.all(refs.map((r) => assets.add(r).catch(() => {})));
      } catch (e) { /* bỏ qua: lần sau sẽ lưu */ }
    }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith('webhub-') && key !== PAGES && key !== ASSETS) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

async function trim(cache, max) {
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - max; i++) await cache.delete(keys[i]);
}

async function networkFirst(request) {
  const cache = await caches.open(PAGES);
  try {
    const res = await fetch(request);
    if (res.ok && res.type === 'basic') {
      const url = new URL(request.url);
      await cache.put(url.pathname, res.clone());
      trim(cache, MAX_PAGES);
    }
    return res;
  } catch (e) {
    const url = new URL(request.url);
    return (await cache.match(url.pathname)) || (await cache.match(offlineFor(url.pathname))) || Response.error();
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(ASSETS);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok) cache.put(request, res.clone());
  return res;
}

async function staleWhileRevalidate(event) {
  const cache = await caches.open(ASSETS);
  const hit = await cache.match(event.request);
  const update = fetch(event.request).then((res) => {
    if (res.ok) cache.put(event.request, res.clone());
    return res;
  });
  if (hit) { event.waitUntil(update.catch(() => {})); return hit; }
  return update;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') { event.respondWith(networkFirst(request)); return; }
  if (url.pathname.startsWith('/_astro/')) { event.respondWith(cacheFirst(request)); return; }
  if (/^\/(icons|pwa)\//.test(url.pathname) || /\/search-index\.json$/.test(url.pathname) || /\.(png|svg|ico|webp|woff2?)$/.test(url.pathname)) {
    event.respondWith(staleWhileRevalidate(event));
  }
});
