const BASE = "/admin/shotline";
const CACHE = "shot-line-v2";

// HTTP responses are private and no-store so a shared or logged-out cache cannot replay them.
// This worker keeps a copy only after the server accepted the admin session. A 401 or 403
// drops that copy, so logging out wins over the offline fallback.
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll([`${BASE}/`, `${BASE}/manifest.webmanifest`, `${BASE}/favicon.svg`])),
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))),
  );
  self.clients.claim();
});

self.addEventListener("message", (event) => {
  if (event.data === "logout") {
    event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key.startsWith("shot-line")).map((key) => caches.delete(key)))));
  }
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || (!url.pathname.startsWith(`${BASE}/`) && url.pathname !== BASE)) return;
  event.respondWith(
    fetch(request).then((response) => {
      if (response.status === 401 || response.status === 403) {
        event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key.startsWith("shot-line")).map((key) => caches.delete(key)))));
        return response;
      }
      if (response.ok && response.type === "basic") {
        const copy = response.clone();
        caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => {});
      }
      return response;
    }).catch(async () => {
      const cached = await caches.match(request);
      if (cached) return cached;
      if (request.mode === "navigate") {
        const home = await caches.match(`${BASE}/`) || await caches.match(`${BASE}/index.html`);
        if (home) return home;
      }
      return new Response("Offline", { status: 503, headers: { "Content-Type": "text/plain" } });
    }),
  );
});
