'use client';
import { useEffect } from 'react';

export default function ServiceWorkerRegistration() {
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;

    // The service worker caches pages/assets; only use it for production builds so it
    // never serves stale modules to the Vite dev server.
    if (!import.meta.env.PROD) {
      navigator.serviceWorker.getRegistrations?.().then((regs) => regs.forEach((r) => r.unregister()));
      return;
    }

    // One-time recovery: delete all old caches (tkd365-v1/v2/v3) that may have
    // poisoned /_next/ chunks from previous deploys.
    if ('caches' in window) {
      caches.keys()?.then((keys) => {
        keys?.filter((k) => k?.startsWith('tkd365-') && k !== 'tkd365-v5')?.forEach((k) => caches.delete(k));
      });
    }

    navigator.serviceWorker?.register('/sw.js', { scope: '/' })?.then((registration) => {
        console.log('[SW] Registered:', registration?.scope);

        // Force the new SW to activate immediately when an update is found
        registration?.addEventListener('updatefound', () => {
          const newWorker = registration?.installing;
          if (!newWorker) return;
          newWorker?.addEventListener('statechange', () => {
            if (newWorker?.state === 'installed' && navigator.serviceWorker?.controller) {
              // New SW is ready — tell it to skip waiting and take control
              newWorker?.postMessage({ type: 'SKIP_WAITING' });
            }
          });
        });

        // Reload once the new SW has taken control so fresh chunks are served
        let refreshing = false;
        navigator.serviceWorker?.addEventListener('controllerchange', () => {
          if (!refreshing) {
            refreshing = true;
            window.location?.reload();
          }
        });

        // Trigger an update check on every page load
        registration?.update()?.catch(() => {});
      })?.catch((err) => {
        console.warn('[SW] Registration failed:', err);
      });
  }, []);

  return null;
}
