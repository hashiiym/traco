const CACHE_NAME = "traco-static-v4";
const PUBLIC_ASSETS = [
  "/",
  "/offline",
  "/manifest.webmanifest",
  "/favicon.ico",
  "/brand/logo-light.png",
  "/brand/logo-dark.png",
  "/brand/symbol-small.png",
  "/brand/app-icon.png",
  "/icons/favicon-16x16.png",
  "/icons/favicon-32x32.png",
  "/icons/apple-touch-icon.png",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/maskable-192.png",
  "/icons/maskable-512.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PUBLIC_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Never cache private financial API responses, auth endpoints, or dynamic app routes
  if (
    url.pathname.startsWith("/api/") ||
    url.pathname === "/login" ||
    url.pathname.startsWith("/login/") ||
    url.pathname === "/onboarding" ||
    url.pathname.startsWith("/dashboard") ||
    url.pathname.startsWith("/transactions") ||
    url.pathname.startsWith("/wallets") ||
    url.pathname.startsWith("/people") ||
    url.pathname.startsWith("/import") ||
    url.pathname.startsWith("/insights") ||
    url.pathname.startsWith("/budgets") ||
    url.pathname.startsWith("/settings")
  ) {
    if (req.mode === "navigate") {
      event.respondWith(
        fetch(req, { cache: "no-store" }).catch(() => caches.match("/offline"))
      );
    }
    return;
  }

  // Navigation requests: network-first with offline fallback
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req).catch(() => caches.match("/offline"))
    );
    return;
  }

  // Static public assets: cache-first
  if (
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/icons/") ||
    url.pathname.startsWith("/brand/") ||
    url.pathname === "/favicon.ico" ||
    url.pathname === "/manifest.webmanifest" ||
    url.pathname === "/pdf.worker.min.mjs"
  ) {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return res;
        });
      })
    );
  }
});
