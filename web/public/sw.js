// The service worker: the app and the last scorecard work offline, and wicket
// alerts arrive even when the app is closed.
const CACHE = 'krikbuzz-v1';

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    // The built files have a hash in their names, so read the names from the page.
    const cache = await caches.open(CACHE);
    const page = await fetch('/', { cache: 'reload' });
    const html = await page.clone().text();
    const files = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map(([, file]) => file);
    await cache.put('/', page);
    await cache.addAll([...files, '/manifest.webmanifest', '/icon.svg', '/icon-192.png']);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) if (name !== CACHE) await caches.delete(name);
    await self.clients.claim();
  })());
});

/** Stamped, so the app can say how old the copy is. */
async function save(request, response) {
  const headers = new Headers(response.headers);
  headers.set('x-saved-at', new Date().toISOString());
  headers.delete('content-encoding'); // the body below is already unpacked
  headers.delete('content-length');
  const cache = await caches.open(CACHE);
  await cache.put(request, new Response(await response.blob(), { status: 200, headers }));
}

async function networkFirst(event, key = event.request) {
  try {
    const response = await fetch(event.request);
    if (response.ok) event.waitUntil(save(key, response.clone()));
    return response;
  } catch (error) {
    const saved = await caches.match(key);
    if (saved) return saved;
    throw error;
  }
}

async function cacheFirst(event) {
  const saved = await caches.match(event.request);
  if (saved) return saved;
  const response = await fetch(event.request);
  if (response.ok) (await caches.open(CACHE)).put(event.request, response.clone());
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin) return;
  // Every address is the same page: the app reads the path itself.
  if (request.mode === 'navigate') event.respondWith(networkFirst(event, '/'));
  else if (url.pathname.startsWith('/assets/')) event.respondWith(cacheFirst(event));
  // What the scorecard needs. Logins, calls and questions are never saved.
  else if (/^\/api\/matches\/[\w-]+(\/balls|\/chat)?$/.test(url.pathname)) event.respondWith(networkFirst(event));
  else if (/^\/(icon|manifest)/.test(url.pathname)) event.respondWith(cacheFirst(event));
});

// ---- wicket alerts ----

self.addEventListener('push', (event) => {
  const { title, body, url } = event.data.json();
  event.waitUntil(self.registration.showNotification(title, {
    body, icon: '/icon-192.png', badge: '/icon-192.png', data: { url },
    tag: 'wicket', renotify: true, // a new wicket replaces the last alert
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const { url } = event.notification.data;
    const open = await self.clients.matchAll({ type: 'window' });
    const existing = open.find((client) => new URL(client.url).pathname.startsWith(url));
    return existing ? existing.focus() : self.clients.openWindow(url);
  })());
});
