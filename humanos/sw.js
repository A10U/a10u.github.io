'use strict';

const scope = self.registration.scope;
const prefix = 'human-os|' + scope + '|';
const cacheName = prefix + 'v6';
const index = new URL('index.html', scope).href;
const rain = new URL('assets/rain.mp3', scope).href;
// Cache narration on demand so users only download languages they listen to.
const guides = new Set(['en','th','zh','ja'].flatMap(code=>[code,code+'-male'])
  .map(name=>new URL('assets/guide-'+name+'.js',scope).href));
const files = new Set([
  './', 'styles.css', 'app.webmanifest',
  'practices.js', 'practices-en.js', 'practices-zh.js', 'practices-ja.js',
  'strings.js', 'storage.js', 'audio.js', 'icons.js', 'app.js', 'analytics.js',
  'assets/lotus.svg', 'assets/icon-192.png', 'assets/icon-512.png',
  'assets/thai.woff2', 'assets/manrope.woff2',
  'assets/bird.webp', 'assets/lake.webp', 'assets/practices.webp', 'assets/rain.mp3'
].map(path => new URL(path, scope).href));

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await cache.addAll([...files].map(url => new Request(url, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(prefix) && key !== cacheName) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

// Keep both launch URLs on the same cached copy of the app.
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || request.headers.has('range')) return;
  const url = new URL(request.url);
  url.search = '';
  url.hash = '';
  const key = url.href === index ? scope : url.href;
  if (!files.has(key) && !guides.has(key)) return;

  event.respondWith((async () => {
    // The recording is versioned with the app. Play immediately on slow connections.
    if (key === rain || guides.has(key)) {
      const saved = await caches.match(key, { cacheName });
      if (saved) return saved;
    }
    try {
      const response = await fetch(request, { cache: 'no-cache' });
      if (response.status === 200 && !response.redirected) {
        const copy = response.clone();
        // A full disk must not stop an online session.
        event.waitUntil(caches.open(cacheName).then(cache => cache.put(key, copy)).catch(() => {}));
      }
      return response;
    } catch (error) {
      const cached = await caches.match(key, { cacheName });
      if (cached) return cached;
      throw error;
    }
  })());
});
