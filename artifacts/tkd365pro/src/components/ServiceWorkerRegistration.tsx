'use client';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { observeServiceWorkerUpdates, requestServiceWorkerUpdate } from '@/lib/serviceWorkerUpdateLifecycle';
import {
  getUnsavedWork,
  guardBeforeUnload,
  subscribeToUnsavedWork,
  type UnsavedWorkItem,
} from '@/lib/unsavedWorkRegistry';

export default function ServiceWorkerRegistration() {
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null);
  const [updateError, setUpdateError] = useState(false);
  const [retryingUpdate, setRetryingUpdate] = useState(false);
  const [isOnline, setIsOnline] = useState(() => typeof navigator === 'undefined' || navigator.onLine);
  const [unsavedWork, setUnsavedWork] = useState<UnsavedWorkItem[]>(() => getUnsavedWork());
  const [showUpdateDetails, setShowUpdateDetails] = useState(true);
  const [confirmDiscarding, setConfirmDiscarding] = useState(false);
  const [applyingUpdate, setApplyingUpdate] = useState(false);
  const lifecycleRef = useRef<ReturnType<typeof observeServiceWorkerUpdates> | null>(null);
  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);
  const retryRef = useRef<(() => void) | null>(null);

  useEffect(() => subscribeToUnsavedWork(() => setUnsavedWork(getUnsavedWork())), []);

  useLayoutEffect(() => {
    if (unsavedWork.length === 0) return;
    const preventUnsavedFormLoss = (event: BeforeUnloadEvent) => {
      guardBeforeUnload(event);
    };
    window.addEventListener('beforeunload', preventUnsavedFormLoss);
    return () => window.removeEventListener('beforeunload', preventUnsavedFormLoss);
  }, [unsavedWork.length]);

  useEffect(() => {
    const markOnline = () => setIsOnline(true);
    const markOffline = () => setIsOnline(false);
    window.addEventListener('online', markOnline);
    window.addEventListener('offline', markOffline);
    return () => {
      window.removeEventListener('online', markOnline);
      window.removeEventListener('offline', markOffline);
    };
  }, []);

  useEffect(() => {
    if (unsavedWork.length === 0) setConfirmDiscarding(false);
  }, [unsavedWork.length]);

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

    const attachLifecycle = (registration: ServiceWorkerRegistration) => {
      if (lifecycleRef.current) return;
      lifecycleRef.current = observeServiceWorkerUpdates(
        navigator.serviceWorker,
        registration,
        (worker) => {
          setWaitingWorker(worker);
          if (worker) setUpdateError(false);
          else setApplyingUpdate(false);
        },
        () => window.location.reload(),
        () => {
          setUpdateError(true);
          setRetryingUpdate(false);
        },
        () => setUpdateError(false),
      );
    };

    const checkForUpdate = async () => {
      setRetryingUpdate(true);
      try {
        let registration = registrationRef.current;
        if (!registration) {
          registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
          if (disposed) return;
          registrationRef.current = registration;
          attachLifecycle(registration);
        }

        const succeeded = await requestServiceWorkerUpdate(registration);
        if (disposed) return;
        if (!succeeded) throw new Error('service-worker-update-failed');
        if (!registration.installing) setUpdateError(false);
      } catch {
        if (!disposed) setUpdateError(true);
      } finally {
        if (!disposed) setRetryingUpdate(false);
      }
    };

    retryRef.current = () => { void checkForUpdate(); };
    void checkForUpdate();

    return () => {
      disposed = true;
      retryRef.current = null;
      lifecycleRef.current?.dispose();
      lifecycleRef.current = null;
      registrationRef.current = null;
    };
  }, []);

  const applyUpdate = (discardUnsavedWork = false) => {
    if (!waitingWorker) return;
    setApplyingUpdate(true);
    if (!lifecycleRef.current?.activate(waitingWorker, { discardUnsavedWork })) {
      setApplyingUpdate(false);
      setWaitingWorker((current) => current?.state === 'installed' ? current : null);
    }
  };

  const requestUpdate = () => {
    if (unsavedWork.length > 0) {
      setConfirmDiscarding(true);
      return;
    }
    applyUpdate();
  };

  if (!waitingWorker && !updateError) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-3 bottom-3 z-[120] mx-auto max-w-2xl rounded-2xl border border-slate-200 bg-white p-4 text-slate-900 shadow-2xl sm:inset-x-5 sm:bottom-5"
    >
      {updateError && (
        <div role="alert" className="mb-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-950">
          <p className="text-sm font-semibold">La mise à jour n’a pas abouti</p>
          <p className="mt-1 text-xs leading-5">
            La version actuellement ouverte reste disponible. Vérifiez votre connexion, puis réessayez.
          </p>
          {!isOnline && (
            <p className="mt-1 text-xs font-medium">Reconnectez-vous à Internet pour relancer le contrôle.</p>
          )}
          <button
            type="button"
            onClick={() => retryRef.current?.()}
            disabled={!isOnline || retryingUpdate}
            className="mt-2 rounded-lg bg-amber-900 px-3 py-2 text-xs font-semibold text-white hover:bg-amber-950 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {retryingUpdate ? 'Nouvelle tentative…' : 'Réessayer'}
          </button>
        </div>
      )}
      {waitingWorker && showUpdateDetails ? (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-semibold">Une mise à jour de TKD365 Pro est prête</p>
            <p className="mt-1 text-xs text-slate-600">
              Elle ne rechargera pas votre session sans votre accord. Vous pouvez continuer et l’appliquer plus tard.
            </p>
            {unsavedWork.length > 0 && (
              <div role="alert" className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                <p className="font-semibold">Saisie non enregistrée détectée</p>
                <p className="mt-1">
                  {unsavedWork.map((item) => item.label).join(' · ')}. Enregistrez-la avant la mise à jour, ou confirmez son abandon.
                </p>
                {confirmDiscarding && (
                  <div className="mt-3 rounded-md border border-amber-300 bg-white p-2.5">
                    <p className="font-semibold">Le rechargement abandonnera cette saisie.</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => applyUpdate(true)}
                        disabled={applyingUpdate}
                        className="rounded-md bg-red-700 px-3 py-2 font-semibold text-white hover:bg-red-800 disabled:opacity-60"
                      >
                        Abandonner et mettre à jour
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDiscarding(false)}
                        disabled={applyingUpdate}
                        className="rounded-md border border-slate-300 px-3 py-2 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                      >
                        Continuer la saisie
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
            {applyingUpdate && (
              <p className="mt-1 text-xs font-medium text-slate-700">Activation de la mise à jour…</p>
            )}
          </div>
          <div className="flex shrink-0 gap-2">
            <button
              type="button"
              onClick={requestUpdate}
              disabled={applyingUpdate}
              className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-700 disabled:cursor-wait disabled:opacity-60"
            >
              {unsavedWork.length > 0 ? 'Vérifier la saisie' : 'Mettre à jour'}
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirmDiscarding(false);
                setShowUpdateDetails(false);
              }}
              disabled={applyingUpdate}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-wait disabled:opacity-60"
            >
              Plus tard
            </button>
          </div>
        </div>
      ) : waitingWorker ? (
        <button
          type="button"
          onClick={() => setShowUpdateDetails(true)}
          className="w-full text-left text-xs font-semibold text-slate-800"
        >
          {unsavedWork.length > 0
            ? `Mise à jour prête · ${unsavedWork.length} saisie(s) à enregistrer`
            : 'Mise à jour disponible — afficher les options'}
        </button>
      ) : null}
    </div>
  );
}
