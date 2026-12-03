/* Cache only the versioned public app shell. Account and other dynamic requests must never enter Cache Storage. */
const VERSION = '__VERSION__';
const PRECACHE = __PRECACHE__;
const SCOPE = self.registration.scope;
const SHELL = new URL('./index.html', SCOPE).href;
const ROOT = new URL('./', SCOPE).href;
const CACHE_PREFIX = 'plenty-shell:' + SCOPE + ':';
const CACHE = CACHE_PREFIX + VERSION;
const PUBLIC_ASSETS = new Set(PRECACHE.map(asset => new URL(asset, SCOPE).href));
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll([...PUBLIC_ASSETS].map(url => new Request(url, { cache: 'reload' })))));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => (key.startsWith(CACHE_PREFIX) && key !== CACHE) || /^plenty-\d+\.\d+\.\d+\+[a-f0-9]{8}$/i.test(key))
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('message', event => { if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting(); });
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || request.headers.has('Authorization')) return;
  const url = new URL(request.url);
  if (url.origin !== new URL(SCOPE).origin || url.search) return;
  if (request.mode === 'navigate') {
    if (url.href !== ROOT && url.href !== SHELL) return;
    event.respondWith(caches.open(CACHE).then(cache => cache.match(SHELL)).then(hit => hit || fetch(request)));
    return;
  }
  if (!PUBLIC_ASSETS.has(url.href)) return;
  event.respondWith(caches.open(CACHE).then(cache => cache.match(request)).then(hit => hit || fetch(request)));
});
