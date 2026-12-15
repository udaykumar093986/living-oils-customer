// Bump this (and the ?v= numbers in index.html) on every release.
const VERSION = "44";
const CACHE = "living-oils-customer-v" + VERSION;
// Only files the storefront actually shows (keeps the first visit light).
const ASSETS = [
  "./",
  "./styles.css?v=" + VERSION,
  "./app.js?v=" + VERSION,
  "./firebase-config.js?v=" + VERSION,
  "./manifest.json",
  "./assets/living-oils-logo.jpg",
  "./assets/living-oils-store.jpg",
  "./assets/icon.svg",
  "./assets/oil-bottle.svg",
  "./assets/groundnut-product.jpg",
  "./assets/kuridi-coconut-photo.jpg",
  "./assets/sunflower-product.jpg",
  "./assets/white-sesame-product.jpg",
  "./assets/black-sesame-product.jpg",
  "./assets/coconut-product.jpg",
  "./assets/banner-800.webp",
  "./assets/banner-1600.webp",
  "./assets/banner.jpg"
];

self.addEventListener("install", (e) => {
  self.skipWaiting();
  e.waitUntil(
    caches.open(CACHE).then(async (c) => {
      for (const asset of ASSETS) {
        try {
          // "reload" skips the browser's HTTP cache, so we never store an outdated copy.
          await c.add(new Request(asset, { cache: "reload" }));
        } catch (err) {
          console.warn("Could not cache:", asset);
        }
      }
    })
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  const url = new URL(e.request.url);
  // Only handle this site's own files; leave Firebase, fonts and maps to the browser.
  if (url.origin !== self.location.origin) return;

  const isCodeOrPage = e.request.mode === "navigate" || /\.(html|js|css|json)$/.test(url.pathname) || url.pathname.endsWith("/");

  if (isCodeOrPage) {
    // Network-first, always checking the server for a newer version; cached copy only when offline.
    e.respondWith(
      fetch(e.request, { cache: "no-cache" })
        .then((r) => {
          if (r.ok) {
            const copy = r.clone();
            caches.open(CACHE).then((c) => c.put(e.request, copy));
          }
          return r;
        })
        .catch(() => caches.match(e.request).then((cached) => cached || caches.match("./")))
    );
  } else {
    // Images: cache-first (they change rarely; bumping VERSION refreshes them).
    e.respondWith(
      caches.match(e.request).then((cached) =>
        cached ||
        fetch(e.request).then((r) => {
          if (r.ok) {
            const copy = r.clone();
            caches.open(CACHE).then((c) => c.put(e.request, copy));
          }
          return r;
        })
      )
    );
  }
});

// Tapping a "New order" notification opens (or focuses) the admin app.
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
    const admin = list.find((c) => c.url.includes("admin.html"));
    return admin ? admin.focus() : self.clients.openWindow("./admin.html");
  }));
});
