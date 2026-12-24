const CACHE_PREFIX = 'tkd365-';
const CACHE_NAME = 'tkd365-v7';
const OFFLINE_PAGE_PATHS = [
  '/arbitre-live-scoring',
  '/competition-day-execution',
  '/unified-checkin',
  '/competition-day-attendance',
  '/tatami-scheduling',
  '/arbiter-score-submission',
];
const STATIC_ASSETS = [
  '/assets/images/app_logo.png',
  '/manifest.json',
  '/favicon.ico',
];

const API_PATH_PREFIXES = [
  '/api',
  '/rest/v1/',
  '/auth/v1/',
  '/storage/v1/',
  '/functions/v1/',
  '/graphql/v1/',
];

const OFFLINE_HTML = '<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Hors ligne — TKD365 pro</title><style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0f1b3d;font-family:system-ui,sans-serif;padding:24px}.c{background:#fff;border-radius:16px;padding:40px;max-width:420px;text-align:center}h1{font-size:22px;margin:0 0 12px;color:#0f172a}p{color:#64748b;font-size:14px;line-height:1.5;margin:0 0 24px}button{width:100%;padding:12px;border:0;border-radius:12px;background:#0f1b3d;color:#fff;font-weight:600;font-size:14px;cursor:pointer}</style></head><body><div class="c"><h1>Mode Hors-ligne</h1><p>Vous êtes actuellement hors-ligne. Reconnectez-vous à internet pour accéder à toutes les fonctionnalités.</p><button onclick="location.reload()">Réessayer</button></div></body></html>';

function offlineResponse() {
  return new Response(OFFLINE_HTML, {
    status: 503,
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });
}

function isSafeToCache(request, response) {
  if (!response.ok || response.type === 'opaque' || request.headers.has('authorization')) return false;
  const cacheControl = response.headers.get('cache-control') ?? '';
  return !/\b(private|no-store)\b/i.test(cacheControl);
}

function cacheKey(url) {
  return `${url.origin}${url.pathname}`;
}

async function migrateOfflinePages(oldCacheNames) {
  const destination = await caches.open(CACHE_NAME);
  for (const name of oldCacheNames) {
    const oldCache = await caches.open(name);
    for (const request of await oldCache.keys()) {
      const url = new URL(request.url);
      const isOfflinePage = OFFLINE_PAGE_PATHS.some((path) =>
        url.pathname === path || url.pathname.startsWith(path + '/'),
      );
      if (
        request.method !== 'GET' ||
        url.origin !== self.location.origin ||
        !isOfflinePage ||
        request.headers.has('authorization')
      ) {
        continue;
      }
      const response = await oldCache.match(request);
      if (response && isSafeToCache(request, response)) {
        await destination.put(cacheKey(url), response.clone());
      }
    }
  }
}

// Install: prepare this version's public shell assets, but leave it waiting for user approval.
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS))
  );
});

// Activate: remove only previous caches owned by TKD365 Pro.
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const oldCacheNames = (await caches.keys())
      .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME);
    try {
      await migrateOfflinePages(oldCacheNames);
    } catch {
      // Cache migration is best-effort; activation must not prevent online access.
    }
    await Promise.all(oldCacheNames.map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

// Message: allow clients to trigger skipWaiting
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

// Push: show notification when a push event is received
self.addEventListener('push', (event) => {
  let data = { title: 'TKD365 pro — Nouveau message', body: 'Vous avez reçu un nouveau message.', url: '/messagerie' };
  try {
    if (event.data) {
      const parsed = event.data.json();
      data = { ...data, ...parsed };
    }
  } catch {
    // ignore parse errors
  }

  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: '/assets/images/app_logo.png',
      badge: '/assets/images/app_logo.png',
      tag: 'tkd365-message',
      renotify: true,
      data: { url: data.url },
    })
  );
});

// Notification click: open or focus the messagerie tab
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = event.notification.data?.url || '/messagerie';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if (client.url.includes(targetUrl) && 'focus' in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});

// Fetch: never intercept cross-origin, authenticated, or API requests.
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  const isApiRequest = API_PATH_PREFIXES.some((prefix) =>
    url.pathname === prefix.replace(/\/$/, '') || url.pathname.startsWith(prefix),
  );
  if (
    request.method !== 'GET' ||
    url.origin !== self.location.origin ||
    isApiRequest ||
    request.headers.has('authorization')
  ) {
    return;
  }

  // Cache only the public application shell for supported competition routes.
  if (request.mode === 'navigate') {
    const isOfflinePage = OFFLINE_PAGE_PATHS.some((p) => url.pathname === p || url.pathname.startsWith(p + '/'));
    event.respondWith(
      (async () => {
        try {
          const response = await fetch(request);
          if (isOfflinePage && isSafeToCache(request, response)) {
            try {
              const cache = await caches.open(CACHE_NAME);
              await cache.put(cacheKey(url), response.clone());
            } catch {
              // A cache failure must not block the online page response.
            }
          }
          return response;
        } catch {
          const cache = await caches.open(CACHE_NAME);
          const cachedPage = isOfflinePage ? await cache.match(cacheKey(url)) : undefined;
          return cachedPage || offlineResponse();
        }
      })(),
    );
    return;
  }

  // Cache only versioned app assets and known public files, never arbitrary JSON responses.
  if (url.pathname.startsWith('/assets/') || STATIC_ASSETS.includes(url.pathname)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_NAME);
        const cached = await cache.match(request);
        if (cached) return cached;
        try {
          const response = await fetch(request);
          if (isSafeToCache(request, response)) {
            try {
              await cache.put(request, response.clone());
            } catch {
              // A cache failure must not block the online asset response.
            }
          }
          return response;
        } catch {
          return new Response('Cette ressource n’est pas disponible hors ligne.', {
            status: 503,
            headers: { 'Content-Type': 'text/plain; charset=utf-8' },
          });
        }
      })(),
    );
    return;
  }
});
