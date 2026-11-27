/* 医学微生物学工作台 · Service Worker
   shell 预缓存 + 优先读缓存，后台顺手更新。改版本号即可让旧缓存失效。 */
const VERSION = 'mm-wb-v4';
const CACHE = VERSION;

const ASSETS = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './data.js',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    caches.match(req).then((hit) => {
      const network = fetch(req)
        .then((res) => {
          if (res && res.status === 200 && res.type !== 'opaque') {
            const copy = res.clone();
            caches.open(CACHE).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(() => {
          // 离线时导航请求回落到首页；其余请求命中缓存就用缓存
          if (req.mode === 'navigate') return caches.match('./index.html');
          return hit || new Response('offline', {
            status: 503,
            headers: { 'content-type': 'text/plain; charset=utf-8' }
          });
        });

      return hit || network;
    })
  );
});
