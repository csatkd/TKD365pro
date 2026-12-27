import assert from 'node:assert/strict';
import test, { afterEach, beforeEach } from 'node:test';

import {
  compareTatamiOfflineAction,
  countLegacyTatamiSessions,
  queueTatamiOfflineUpdate,
  readTatamiOfflineQueue,
} from '../../artifacts/tkd365pro/src/lib/tatamiOfflineQueue.ts';

function createLocalStorage() {
  const store = new Map();
  return {
    get length() {
      return store.size;
    },
    key(index) {
      return [...store.keys()][index] ?? null;
    },
    getItem(key) {
      return store.get(key) ?? null;
    },
    setItem(key, value) {
      store.set(key, String(value));
    },
    removeItem(key) {
      store.delete(key);
    },
  };
}

const originalWindow = globalThis.window;
let localStorage;

beforeEach(() => {
  localStorage = createLocalStorage();
  globalThis.window = { localStorage };
});

afterEach(() => {
  if (originalWindow === undefined) delete globalThis.window;
  else globalThis.window = originalWindow;
});

const session = {
  id: 'session-1',
  competition_id: 'competition-1',
  current_match_id: 'match-1',
  round_number: 1,
  tatami_status: 'active',
  red_score: 0,
  red_gam_jeom: 0,
  blue_score: 0,
  blue_gam_jeom: 0,
  time_remaining_secs: 120,
  is_running: true,
};

test('queues are scoped to the account and preserve the first server baseline', () => {
  assert.equal(queueTatamiOfflineUpdate('account-a', session, { red_score: 1 }).ok, true);
  assert.equal(queueTatamiOfflineUpdate('account-a', { ...session, red_score: 1 }, { red_score: 2 }).ok, true);

  const accountA = readTatamiOfflineQueue('account-a');
  const accountB = readTatamiOfflineQueue('account-b');
  assert.equal(accountA.actions.length, 1);
  assert.equal(accountA.actions[0].base.red_score, 0);
  assert.equal(accountA.actions[0].changes.red_score, 2);
  assert.equal(accountB.actions.length, 0);
});

test('sync comparison distinguishes already-applied, safe and conflicting server values', () => {
  assert.equal(queueTatamiOfflineUpdate('account-a', session, { red_score: 3 }).ok, true);
  const action = readTatamiOfflineQueue('account-a').actions[0];

  assert.equal(compareTatamiOfflineAction({ ...session, red_score: 0 }, action), 'safe_to_apply');
  assert.equal(compareTatamiOfflineAction({ ...session, red_score: 3 }, action), 'already_applied');
  assert.equal(compareTatamiOfflineAction({ ...session, red_score: 2 }, action), 'conflict');
});

test('legacy unscoped sessions are reported but left untouched', () => {
  const legacy = { oldSessionA: { red_score: 4 }, oldSessionB: { blue_score: 2 } };
  localStorage.setItem('tkd365_offline_sessions', JSON.stringify(legacy));

  assert.equal(countLegacyTatamiSessions(), 2);
  assert.equal(localStorage.getItem('tkd365_offline_sessions'), JSON.stringify(legacy));
});
