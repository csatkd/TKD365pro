const CACHE_NAME = 'tkd365-v6';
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
];

const OFFLINE_HTML = '<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Hors ligne — TKD365 pro</title><style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0f1b3d;font-family:system-ui,sans-serif;padding:24px}.c{background:#fff;border-radius:16px;padding:40px;max-width:420px;text-align:center}h1{font-size:22px;margin:0 0 12px;color:#0f172a}p{color:#64748b;font-size:14px;line-height:1.5;margin:0 0 24px}button{width:100%;padding:12px;border:0;border-radius:12px;background:#0f1b3d;color:#fff;font-weight:600;font-size:14px;cursor:pointer}</style></head><body><div class="c"><h1>Mode Hors-ligne</h1><p>Vous êtes actuellement hors-ligne. Reconnectez-vous à internet pour accéder à toutes les fonctionnalités.</p><button onclick="location.reload()">Réessayer</button></div></body></html>';

function offlineResponse() {
  return new Response(OFFLINE_HTML, {
    status: 503,
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });
}

// Install: cache static assets
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(STATIC_ASSETS).catch(() => {
        // Non-fatal: some assets may not be available at install time
      });
    })
  );
  self.skipWaiting();
});

// Activate: clean up old caches
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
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

// Fetch: network-first with cache fallback
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Skip non-GET, chrome-extension, and supabase API calls
  if (
    request.method !== 'GET' ||
    url.protocol === 'chrome-extension:' ||
    url.hostname.includes('supabase.co') ||
    url.pathname.startsWith('/api/')
  ) {
    return;
  }

  // CRITICAL: Never intercept Next.js build artifacts — these are content-hashed
  // and must always come from the network to prevent webpack module ID mismatches
  // after deploys. The browser HTTP cache handles these correctly on its own.
  if (
    url.pathname.startsWith('/_next/') ||
    url.pathname.includes('webpack') ||
    url.pathname.includes('.hot-update.')
  ) {
    return;
  }

  // For navigation requests: network-first — fallback to a cached competition-day screen, then /offline.
  if (request.mode === 'navigate') {
    const isOfflinePage = OFFLINE_PAGE_PATHS.some((p) => url.pathname === p || url.pathname.startsWith(p + '/'));
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (isOfflinePage && response.ok) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(url.pathname, clone));
          }
          return response;
        })
        .catch(() => {
          const pageFallback = isOfflinePage ? caches.match(url.pathname) : Promise.resolve(undefined);
          return pageFallback.then((cachedPage) => cachedPage || offlineResponse());
        })
    );
    return;
  }

  // For static assets (non-Next.js): cache-first
  if (url.pathname.match(/\.(css|png|jpg|jpeg|svg|ico|woff2?|ttf|webp)$/)) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((response) => {
            if (response.ok) {
              const clone = response.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
            }
            return response;
          })
      )
    );
    return;
  }

  // Default: network-first
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
        }
        return response;
      })
      .catch(() => caches.match(request).then((cached) => cached || offlineResponse()))
  );
});
