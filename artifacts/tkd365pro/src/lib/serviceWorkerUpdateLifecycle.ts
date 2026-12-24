import { hasUnsavedWork } from './unsavedWorkRegistry';

export interface ServiceWorkerUpdateLifecycle {
  activate(worker: ServiceWorker, options?: { discardUnsavedWork?: boolean }): boolean;
  dispose(): void;
}

export function observeServiceWorkerUpdates(
  container: ServiceWorkerContainer,
  registration: ServiceWorkerRegistration,
  onWaitingWorkerChange: (worker: ServiceWorker | null) => void,
  onAcceptedUpdate: () => void,
): ServiceWorkerUpdateLifecycle {
  let acceptedWorker: ServiceWorker | null = null;
  const observedWorkers = new Set<ServiceWorker>();
  const workerListeners = new Map<ServiceWorker, EventListener>();

  const publishWaitingWorker = () => {
    const waiting = registration.waiting;
    onWaitingWorkerChange(container.controller ? waiting : null);
  };

  const observeWorker = (worker: ServiceWorker | null) => {
    if (!worker || observedWorkers.has(worker)) return;
    observedWorkers.add(worker);

    const onStateChange: EventListener = () => {
      if (worker.state === 'installed' && container.controller) {
        onWaitingWorkerChange(worker);
      } else if (worker.state === 'activated' || worker.state === 'redundant') {
        publishWaitingWorker();
      }
    };

    workerListeners.set(worker, onStateChange);
    worker.addEventListener('statechange', onStateChange);

    if (worker.state === 'installed' && container.controller) {
      onWaitingWorkerChange(worker);
    }
  };

  const onUpdateFound = () => observeWorker(registration.installing);
  const onControllerChange = () => {
    if (
      acceptedWorker
      && container.controller === acceptedWorker
      && acceptedWorker.state === 'activated'
    ) {
      acceptedWorker = null;
      onAcceptedUpdate();
    } else {
      publishWaitingWorker();
    }
  };

  registration.addEventListener('updatefound', onUpdateFound);
  container.addEventListener('controllerchange', onControllerChange);
  observeWorker(registration.waiting);
  observeWorker(registration.installing);

  return {
    activate(worker, options = {}) {
      if (
        acceptedWorker
        || worker.state !== 'installed'
        || !container.controller
        || (registration.waiting !== worker && registration.installing !== worker)
      ) {
        publishWaitingWorker();
        return false;
      }

      if (hasUnsavedWork() && !options.discardUnsavedWork) {
        return false;
      }

      try {
        acceptedWorker = worker;
        worker.postMessage({ type: 'SKIP_WAITING' });
        return true;
      } catch {
        acceptedWorker = null;
        return false;
      }
    },
    dispose() {
      registration.removeEventListener('updatefound', onUpdateFound);
      container.removeEventListener('controllerchange', onControllerChange);
      workerListeners.forEach((listener, worker) => worker.removeEventListener('statechange', listener));
      workerListeners.clear();
      observedWorkers.clear();
    },
  };
}
