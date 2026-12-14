const CACHE_NAME = "traco-static-v7";

// Explicit allowlist of static, non-session public assets safe for precaching.
// Never precache session-dependent HTML (including "/") or authentication routes.
const STATIC_ASSET_ALLOWLIST = [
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
  "/icons/maskable-512.png",
];

const STATIC_CACHEABLE_PREFIXES = [
  "/_next/static/",
  "/icons/",
  "/brand/",
];

const STATIC_CACHEABLE_EXACT = new Set([
  "/favicon.ico",
  "/manifest.webmanifest",
  "/pdf.worker.min.mjs",
]);

const PROTECTED_OR_AUTH_PREFIXES = [
  "/api/",
  "/__clerk",
  "/login",
  "/sign-up",
  "/sso-callback",
  "/onboarding",
  "/dashboard",
  "/transactions",
  "/wallets",
  "/people",
  "/import",
  "/insights",
  "/savings",
  "/wishlist",
  "/budgets",
  "/settings",
];

function isProtectedOrAuthPath(pathname) {
  return PROTECTED_OR_AUTH_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(prefix)
  );
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSET_ALLOWLIST))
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

  // Never cache Clerk, auth routes, API endpoints, or session-protected app routes
  if (isProtectedOrAuthPath(url.pathname) || url.pathname === "/") {
    if (req.mode === "navigate") {
      event.respondWith(
        fetch(req, { cache: "no-store" }).catch(() => caches.match("/offline"))
      );
    }
    return;
  }

  // Other navigations (e.g. /offline): network-first without caching HTML
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req, { cache: "no-store" }).catch(() => caches.match("/offline"))
    );
    return;
  }

  // Only cache explicitly allowlisted public static assets
  const isAllowlistedStatic =
    STATIC_CACHEABLE_PREFIXES.some((p) => url.pathname.startsWith(p)) ||
    STATIC_CACHEABLE_EXACT.has(url.pathname);

  if (!isAllowlistedStatic) return;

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
});
