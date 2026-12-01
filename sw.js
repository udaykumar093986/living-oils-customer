const CACHE = "living-oils-customer-v36";
// Only files the storefront actually shows (keeps the first visit light).
const ASSETS = [
  "./",
  "./index.html",
  "./styles.css",
  "./app.js",
  "./firebase-config.js",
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
          await c.add(asset);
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

// Network-first for pages, scripts, and styles; cache-fallback for offline assets
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  
  const url = new URL(e.request.url);
  const isCodeOrPage = url.pathname.endsWith(".html") || url.pathname.endsWith(".js") || url.pathname.endsWith(".css") || url.pathname.endsWith("/") || !url.pathname.includes(".");

  if (isCodeOrPage) {
    e.respondWith(
      fetch(e.request)
        .then((r) => {
          const copy = r.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copy));
          return r;
        })
        .catch(() => caches.match(e.request).then((cached) => cached || caches.match("./index.html")))
    );
  } else {
    e.respondWith(
      caches.match(e.request).then((cached) =>
        cached ||
        fetch(e.request).then((r) => {
          const copy = r.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copy));
          return r;
        })
      )
    );
  }
});
