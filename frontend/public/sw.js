const CACHE_NAME = 'recipe-site-v7';
const SCOPE = self.registration.scope; // e.g. https://host/recipes/
const NAV_TIMEOUT_MS = 3500;

// Pre-cache the app shell (index.html + its hashed JS/CSS) so the app can open
// with no connection at all, e.g. in a shop with no signal or on a plane.
async function precacheShell() {
  const cache = await caches.open(CACHE_NAME);
  const res = await fetch(SCOPE, { cache: 'reload' });
  if (!res.ok) return;
  const html = await res.clone().text();
  await cache.put(SCOPE, res);
  const assetUrls = [...html.matchAll(/(?:src|href)="([^"]+\/assets\/[^"]+\.(?:js|css))"/g)]
    .map((m) => new URL(m[1], SCOPE).href);
  await Promise.all(
    assetUrls.map((u) =>
      fetch(u).then((r) => (r.ok ? cache.put(u, r) : undefined)).catch(() => undefined)
    )
  );
}

self.addEventListener('install', (event) => {
  event.waitUntil(precacheShell().catch(() => undefined).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function putInCache(request, response) {
  if (response && (response.ok || response.type === 'opaque')) {
    const clone = response.clone();
    caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
  }
}

function networkWithTimeout(request, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms);
    fetch(request).then(
      (r) => { clearTimeout(timer); resolve(r); },
      (e) => { clearTimeout(timer); reject(e); }
    );
  });
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Navigations: try the network briefly, otherwise fall back to the cached shell.
  if (request.mode === 'navigate') {
    event.respondWith(
      networkWithTimeout(request, NAV_TIMEOUT_MS)
        .then((response) => {
          putInCache(SCOPE, response);
          return response;
        })
        .catch(async () => {
          const cached = await caches.match(SCOPE, { ignoreSearch: true });
          return cached || new Response('Offline', { status: 503 });
        })
    );
    return;
  }

  // Google Fonts: stale-while-revalidate.
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    event.respondWith(
      caches.match(request).then((cached) => {
        const fresh = fetch(request).then((r) => { putInCache(request, r); return r; }).catch(() => cached);
        return cached || fresh;
      })
    );
    return;
  }

  // Never intercept other cross-origin traffic (Supabase, Pexels, ...).
  if (url.origin !== self.location.origin) return;

  // Hashed build assets are immutable: cache-first.
  if (/\/assets\/.*\.(js|css)$/.test(url.pathname)) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          putInCache(request, response);
          return response;
        });
      })
    );
    return;
  }

  // Everything else same-origin: network-first, cache fallback.
  event.respondWith(
    fetch(request)
      .then((response) => {
        putInCache(request, response);
        return response;
      })
      .catch(() =>
        caches.match(request).then((cached) => cached || new Response('Offline', { status: 503 }))
      )
  );
});
