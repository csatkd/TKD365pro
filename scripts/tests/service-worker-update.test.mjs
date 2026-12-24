import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import vm from 'node:vm';

import {
  observeServiceWorkerUpdates,
  requestServiceWorkerUpdate,
} from '../../artifacts/tkd365pro/src/lib/serviceWorkerUpdateLifecycle.ts';
import { setUnsavedWork } from '../../artifacts/tkd365pro/src/lib/unsavedWorkRegistry.ts';

const serviceWorkerSource = await readFile(
  fileURLToPath(new URL('../../artifacts/tkd365pro/public/sw.js', import.meta.url)),
  'utf8',
);

class FakeWorker extends EventTarget {
  constructor(state = 'installing') {
    super();
    this.state = state;
    this.messages = [];
  }

  postMessage(message) {
    this.messages.push(message);
  }

  transition(state) {
    this.state = state;
    this.dispatchEvent(new Event('statechange'));
  }
}

class FakeRegistration extends EventTarget {
  active = null;
  waiting = null;
  installing = null;
}

class FakeServiceWorkerContainer extends EventTarget {
  constructor(controller = null) {
    super();
    this.controller = controller;
  }
}

class FakeCache {
  constructor() {
    this.entries = new Map();
    this.addedAssets = [];
  }

  async addAll(assets) {
    this.addedAssets.push(...assets);
  }

  async match(request) {
    return this.entries.get(typeof request === 'string' ? request : request.url);
  }

  async put(request, response) {
    const key = typeof request === 'string' ? request : request.url;
    this.entries.set(key, response);
    this.requests.set(key, typeof request === 'string' ? new Request(request) : request);
  }

  requests = new Map();

  async keys() {
    return [...this.requests.values()];
  }
}

function loadServiceWorker(fetchImplementation = async () => new Response('ok')) {
  const listeners = new Map();
  const deletedCaches = [];
  const cacheMap = new Map([
    ['tkd365-v6', new FakeCache()],
    ['tkd365-v7', new FakeCache()],
    ['unrelated-app-cache', new FakeCache()],
  ]);
  let skipWaitingCount = 0;
  let clientsClaimCount = 0;

  const self = {
    location: { origin: 'https://tkd.test' },
    addEventListener(type, listener) {
      listeners.set(type, listener);
    },
    skipWaiting() {
      skipWaitingCount += 1;
    },
    clients: {
      claim() {
        clientsClaimCount += 1;
        return Promise.resolve();
      },
      matchAll: async () => [],
      openWindow: async () => undefined,
    },
    registration: { showNotification: async () => undefined },
  };
  const caches = {
    async keys() {
      return [...cacheMap.keys()];
    },
    async open(name) {
      if (!cacheMap.has(name)) cacheMap.set(name, new FakeCache());
      return cacheMap.get(name);
    },
    async delete(name) {
      deletedCaches.push(name);
      return cacheMap.delete(name);
    },
    async match(key) {
      for (const cache of cacheMap.values()) {
        const result = await cache.match(key);
        if (result) return result;
      }
      return undefined;
    },
  };

  vm.runInNewContext(serviceWorkerSource, {
    self,
    caches,
    URL,
    Request,
    Response,
    Promise,
    fetch: fetchImplementation,
  });

  return {
    listeners,
    caches,
    cacheMap,
    deletedCaches,
    get skipWaitingCount() { return skipWaitingCount; },
    get clientsClaimCount() { return clientsClaimCount; },
  };
}

test('a new worker installs into a waiting state until explicitly approved', async () => {
  const sw = loadServiceWorker();
  let installPromise;

  sw.listeners.get('install')({ waitUntil: (promise) => { installPromise = promise; } });
  await installPromise;

  assert.equal(sw.skipWaitingCount, 0);
  assert.deepEqual(sw.cacheMap.get('tkd365-v7').addedAssets, [
    '/assets/images/app_logo.png',
    '/manifest.json',
    '/favicon.ico',
  ]);
});

test('only an accepted update reloads the client, once', () => {
  const oldWorker = new FakeWorker('activated');
  const container = new FakeServiceWorkerContainer(oldWorker);
  const registration = new FakeRegistration();
  let readyWorker = null;
  let reloadCount = 0;
  const lifecycle = observeServiceWorkerUpdates(
    container,
    registration,
    (worker) => { readyWorker = worker; },
    () => { reloadCount += 1; },
  );
  const newWorker = new FakeWorker();
  registration.installing = newWorker;
  registration.waiting = newWorker;
  registration.dispatchEvent(new Event('updatefound'));
  newWorker.transition('installed');

  assert.equal(readyWorker, newWorker);
  container.dispatchEvent(new Event('controllerchange'));
  assert.equal(reloadCount, 0);

  assert.equal(lifecycle.activate(newWorker), true);
  assert.deepEqual(newWorker.messages, [{ type: 'SKIP_WAITING' }]);
  newWorker.transition('activated');
  registration.waiting = null;
  registration.installing = null;
  container.controller = newWorker;
  container.dispatchEvent(new Event('controllerchange'));
  container.dispatchEvent(new Event('controllerchange'));
  assert.equal(reloadCount, 1);

  lifecycle.dispose();
});

test('unsaved edits block activation unless the user explicitly discards them', () => {
  const oldWorker = new FakeWorker('activated');
  const container = new FakeServiceWorkerContainer(oldWorker);
  const registration = new FakeRegistration();
  const newWorker = new FakeWorker('installed');
  registration.waiting = newWorker;
  const lifecycle = observeServiceWorkerUpdates(container, registration, () => {}, () => {});
  setUnsavedWork('test-score-form', 'Score non soumis', true);

  try {
    assert.equal(lifecycle.activate(newWorker), false);
    assert.equal(newWorker.messages.length, 0);
    assert.equal(lifecycle.activate(newWorker, { discardUnsavedWork: true }), true);
    assert.deepEqual(newWorker.messages, [{ type: 'SKIP_WAITING' }]);
  } finally {
    setUnsavedWork('test-score-form', 'Score non soumis', false);
    lifecycle.dispose();
  }
});

test('a failed worker installation is reported without replacing the active worker', async () => {
  const activeWorker = new FakeWorker('activated');
  const container = new FakeServiceWorkerContainer(activeWorker);
  const registration = new FakeRegistration();
  registration.active = activeWorker;
  const failedWorker = new FakeWorker('installing');
  registration.installing = failedWorker;
  const failures = [];
  const lifecycle = observeServiceWorkerUpdates(
    container,
    registration,
    () => {},
    () => {},
    () => failures.push('installation'),
  );

  registration.installing = null;
  failedWorker.transition('redundant');
  await Promise.resolve();

  assert.deepEqual(failures, ['installation']);
  assert.equal(container.controller, activeWorker);
  assert.equal(registration.active, activeWorker);
  lifecycle.dispose();
});

test('a network failure can be retried successfully and clears the failed check', async () => {
  let attempts = 0;
  const registration = {
    async update() {
      attempts += 1;
      if (attempts === 1) throw new Error('network unavailable');
    },
  };

  assert.equal(await requestServiceWorkerUpdate(registration), false);
  assert.equal(await requestServiceWorkerUpdate(registration), true);
  assert.equal(attempts, 2);
});

test('an initial installation without an active controller does not show an update prompt', () => {
  const container = new FakeServiceWorkerContainer();
  const registration = new FakeRegistration();
  registration.waiting = new FakeWorker('installed');
  const updates = [];
  const lifecycle = observeServiceWorkerUpdates(
    container,
    registration,
    (worker) => updates.push(worker),
    () => assert.fail('Initial installation must not reload the page'),
  );

  assert.deepEqual(updates, []);
  lifecycle.dispose();
});

test('activation deletes only caches owned by TKD365 Pro', async () => {
  const sw = loadServiceWorker();
  let activatePromise;

  sw.listeners.get('activate')({ waitUntil: (promise) => { activatePromise = promise; } });
  await activatePromise;

  assert.deepEqual(sw.deletedCaches, ['tkd365-v6']);
  assert.equal(sw.cacheMap.has('unrelated-app-cache'), true);
  assert.equal(sw.clientsClaimCount, 1);
});

test('a failed precache does not delete the cache used by the active version', async () => {
  const sw = loadServiceWorker();
  const activeCache = sw.cacheMap.get('tkd365-v6');
  const currentCache = sw.cacheMap.get('tkd365-v7');
  currentCache.addAll = async () => { throw new Error('asset download failed'); };
  let installPromise;

  sw.listeners.get('install')({ waitUntil: (promise) => { installPromise = promise; } });

  await assert.rejects(installPromise, /asset download failed/);
  assert.equal(sw.cacheMap.get('tkd365-v6'), activeCache);
  assert.equal(sw.deletedCaches.length, 0);
  assert.equal(sw.skipWaitingCount, 0);
});

test('activation carries forward only safe competition page caches', async () => {
  const sw = loadServiceWorker();
  const oldCache = sw.cacheMap.get('tkd365-v6');
  await oldCache.put(
    'https://tkd.test/competition-day-execution?old=1',
    new Response('public competition shell'),
  );
  await oldCache.put(
    'https://tkd.test/competition-day-attendance',
    new Response('private shell', { headers: { 'Cache-Control': 'private, no-store' } }),
  );
  await oldCache.put(
    'https://tkd.test/api/private',
    new Response('private API response'),
  );
  let activatePromise;

  sw.listeners.get('activate')({ waitUntil: (promise) => { activatePromise = promise; } });
  await activatePromise;

  const activeCache = sw.cacheMap.get('tkd365-v7');
  assert.equal(
    await (await activeCache.match('https://tkd.test/competition-day-execution'))?.text(),
    'public competition shell',
  );
  assert.equal(activeCache.entries.has('https://tkd.test/competition-day-attendance'), false);
  assert.equal(activeCache.entries.has('https://tkd.test/api/private'), false);
});

test('the explicit message activates the waiting worker', () => {
  const sw = loadServiceWorker();

  sw.listeners.get('message')({ data: { type: 'SKIP_WAITING' } });

  assert.equal(sw.skipWaitingCount, 1);
});

test('private API, external Supabase, and authorization requests are never intercepted', () => {
  const sw = loadServiceWorker();
  const requests = [
    { url: 'https://tkd.test/api/private', method: 'GET', mode: 'cors', headers: new Headers() },
    { url: 'https://tkd.test/rest/v1/athletes', method: 'GET', mode: 'cors', headers: new Headers() },
    { url: 'https://tkd.test/private-report.json', method: 'GET', mode: 'cors', headers: new Headers() },
    { url: 'https://project.supabase.co/rest/v1/athletes', method: 'GET', mode: 'cors', headers: new Headers() },
    { url: 'https://tkd.test/private-data', method: 'GET', mode: 'cors', headers: new Headers({ authorization: 'test' }) },
  ];

  for (const request of requests) {
    let intercepted = false;
    sw.listeners.get('fetch')({
      request,
      respondWith() { intercepted = true; },
    });
    assert.equal(intercepted, false, `unexpectedly intercepted ${request.url}`);
  }
});

test('a private competition-page response is not cached', async () => {
  const sw = loadServiceWorker(async () => new Response('private shell', {
    headers: { 'Cache-Control': 'private, no-store' },
  }));
  let responsePromise;
  const request = {
    url: 'https://tkd.test/competition-day-execution?competition=secret',
    method: 'GET',
    mode: 'navigate',
    headers: new Headers(),
  };

  sw.listeners.get('fetch')({
    request,
    respondWith(promise) { responsePromise = promise; },
    waitUntil() { assert.fail('Private response must not start a cache write'); },
  });

  const response = await responsePromise;
  assert.equal(await response.text(), 'private shell');
  assert.equal(sw.cacheMap.get('tkd365-v7').entries.size, 0);
});

test('cached navigation keys omit query parameters', async () => {
  const sw = loadServiceWorker(async () => new Response('public shell', {
    headers: { 'Cache-Control': 'public, max-age=60' },
  }));
  let responsePromise;
  const request = {
    url: 'https://tkd.test/competition-day-execution?competition=event-1',
    method: 'GET',
    mode: 'navigate',
    headers: new Headers(),
  };

  sw.listeners.get('fetch')({
    request,
    respondWith(promise) { responsePromise = promise; },
    waitUntil() { assert.fail('Cache writes are awaited as part of the response'); },
  });

  await responsePromise;
  assert.equal(
    sw.cacheMap.get('tkd365-v7').entries.has('https://tkd.test/competition-day-execution'),
    true,
  );
});
