const CACHE_NAME = 'tkd365-v4';
const SCORING_PATHS = ['/arbitre-live-scoring'];
const STATIC_ASSETS = [
  '/offline',
  '/assets/images/app_logo.png',
  '/manifest.json',
];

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
  let data = { title: 'TKD365 — Nouveau message', body: 'Vous avez reçu un nouveau message.', url: '/messagerie' };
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

  // For navigation requests: network-first — fallback to cached scoring page, then /offline
  if (request.mode === 'navigate') {
    const isScoringPage = SCORING_PATHS.some((p) => url.pathname === p || url.pathname.startsWith(p + '/'));
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (isScoringPage && response.ok) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(url.pathname, clone));
          }
          return response;
        })
        .catch(() => {
          const scoringFallback = isScoringPage ? caches.match(url.pathname) : Promise.resolve(undefined);
          return scoringFallback.then((scoringCached) =>
            scoringCached ||
            caches.match('/offline').then(
              (cached) => cached || new Response('Hors ligne', { status: 503 })
            )
          );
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
      .catch(() => caches.match(request).then((cached) => cached || new Response('Hors ligne', { status: 503 })))
  );
});
