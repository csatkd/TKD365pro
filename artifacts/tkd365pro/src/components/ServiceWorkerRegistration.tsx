'use client';
import { useEffect, useRef, useState } from 'react';
import { observeServiceWorkerUpdates } from '@/lib/serviceWorkerUpdateLifecycle';

export default function ServiceWorkerRegistration() {
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null);
  const [showUpdateDetails, setShowUpdateDetails] = useState(true);
  const [applyingUpdate, setApplyingUpdate] = useState(false);
  const lifecycleRef = useRef<ReturnType<typeof observeServiceWorkerUpdates> | null>(null);

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;

    if (!import.meta.env.PROD) {
      void navigator.serviceWorker.getRegistrations()
        .then((registrations) => registrations
          .filter((registration) => {
            const workers = [registration.active, registration.waiting, registration.installing];
            return workers.some((worker) => worker && new URL(worker.scriptURL).pathname === '/sw.js');
          })
          .forEach((registration) => void registration.unregister()))
        .catch(() => {});
      return;
    }

    let disposed = false;
    let lifecycle: ReturnType<typeof observeServiceWorkerUpdates> | null = null;

    void navigator.serviceWorker.register('/sw.js', { scope: '/' })
      .then((registration) => {
        if (disposed) return;

        lifecycle = observeServiceWorkerUpdates(
          navigator.serviceWorker,
          registration,
          (worker) => {
            setWaitingWorker(worker);
            if (!worker) setApplyingUpdate(false);
          },
          () => window.location.reload(),
        );
        lifecycleRef.current = lifecycle;
        void registration.update().catch(() => {});
      })
      .catch((error: unknown) => {
        console.warn('[SW] Registration failed:', error);
      });

    return () => {
      disposed = true;
      lifecycle?.dispose();
      lifecycleRef.current = null;
    };
  }, []);

  const applyUpdate = () => {
    if (!waitingWorker) return;
    setApplyingUpdate(true);
    if (!lifecycleRef.current?.activate(waitingWorker)) {
      setApplyingUpdate(false);
      setWaitingWorker(null);
    }
  };

  if (!waitingWorker) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-3 bottom-3 z-[120] mx-auto max-w-2xl rounded-2xl border border-slate-200 bg-white p-4 text-slate-900 shadow-2xl sm:inset-x-5 sm:bottom-5"
    >
      {showUpdateDetails ? (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-semibold">Une mise à jour de TKD365 Pro est prête</p>
            <p className="mt-1 text-xs text-slate-600">
              Elle ne rechargera pas votre session sans votre accord. Vous pouvez continuer et l’appliquer plus tard.
            </p>
            {applyingUpdate && (
              <p className="mt-1 text-xs font-medium text-slate-700">Activation de la mise à jour…</p>
            )}
          </div>
          <div className="flex shrink-0 gap-2">
            <button
              type="button"
              onClick={applyUpdate}
              disabled={applyingUpdate}
              className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-700 disabled:cursor-wait disabled:opacity-60"
            >
              Mettre à jour
            </button>
            <button
              type="button"
              onClick={() => setShowUpdateDetails(false)}
              disabled={applyingUpdate}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-wait disabled:opacity-60"
            >
              Plus tard
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setShowUpdateDetails(true)}
          className="w-full text-left text-xs font-semibold text-slate-800"
        >
          Mise à jour disponible — afficher les options
        </button>
      )}
    </div>
  );
}
