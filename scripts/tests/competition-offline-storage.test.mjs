import assert from 'node:assert/strict';
import test, { afterEach, beforeEach } from 'node:test';

import {
  clearCompetitionSnapshotsForUser,
  readCompetitionSnapshot,
  writeCompetitionSnapshot,
} from '../../artifacts/tkd365pro/src/lib/competitionOfflineStore.ts';
import {
  readCompetitionDayAttendanceQueue,
  writeCompetitionDayAttendanceQueue,
} from '../../artifacts/tkd365pro/src/lib/competitionDayOfflineAttendance.ts';
import {
  cachePairings,
  archiveQueuedScoreAfterConflictReview,
  clearOfflineScoreCachesForUser,
  enqueueScore,
  getQueue,
  readCachedPairings,
  summarizeOfflineScoreQueue,
  updateQueuedScore,
} from '../../artifacts/tkd365pro/src/lib/offlineScoreQueue.ts';
import {
  enqueueSlotScore,
  getQueuedSlotScores,
  updateQueuedSlotScore,
} from '../../artifacts/tkd365pro/src/lib/offlineSlotScoreQueue.ts';

function createLocalStorage() {
  const store = new Map();
  return {
    failWrites: false,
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
      if (this.failWrites) throw new Error('QuotaExceededError');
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

test('returns a stale but usable competition snapshot and isolates its scope', () => {
  const userId = 'official:one';
  const scope = 'competition-day-data';
  const competitionId = 'event/2026';
  const savedAt = new Date(Date.now() - 26 * 60 * 60 * 1000).toISOString();
  const key = `tkd365-field-snapshot-v1:${encodeURIComponent(userId)}:${encodeURIComponent(scope)}:${encodeURIComponent(competitionId)}`;
  const data = [{ id: 'entry-1', status: 'present' }];

  localStorage.setItem(key, JSON.stringify({ version: 1, userId, competitionId, savedAt, data }));

  assert.deepEqual(readCompetitionSnapshot(userId, scope, competitionId), { data, savedAt, stale: true });
  assert.equal(readCompetitionSnapshot('official:two', scope, competitionId), null);
  assert.equal(readCompetitionSnapshot(userId, scope, 'another-event'), null);
});

test('clearing one account’s snapshots leaves another account’s snapshots intact', () => {
  writeCompetitionSnapshot('official-a', 'pairings', 'event-1', [{ id: 'match-a' }]);
  writeCompetitionSnapshot('official-b', 'pairings', 'event-1', [{ id: 'match-b' }]);

  clearCompetitionSnapshotsForUser('official-a');

  assert.equal(readCompetitionSnapshot('official-a', 'pairings', 'event-1'), null);
  assert.deepEqual(
    readCompetitionSnapshot('official-b', 'pairings', 'event-1')?.data,
    [{ id: 'match-b' }],
  );
});

test('score actions survive a simulated reload and remain isolated by account', () => {
  const action = enqueueScore({
    id: 'score-1',
    userId: 'referee-a',
    kind: 'kyorugi',
    competitionId: 'event-1',
    pairingId: 'pairing-1',
    payload: { red: 4, blue: 2 },
    pairing: { id: 'pairing-1' },
  });

  assert.equal(action.status, 'pending');
  assert.deepEqual(getQueue('referee-a').map(({ id, payload }) => ({ id, payload })), [
    { id: 'score-1', payload: { red: 4, blue: 2 } },
  ]);
  assert.deepEqual(getQueue('referee-b'), []);

  updateQueuedScore('referee-a', 'score-1', {
    status: 'conflict',
    errorMessage: 'Le résultat serveur a changé.',
  });

  const reloaded = getQueue('referee-a');
  assert.equal(reloaded[0].status, 'conflict');
  assert.equal(reloaded[0].payload.red, 4);
  assert.equal(reloaded[0].errorMessage, 'Le résultat serveur a changé.');
});

test('queue summary separates retryable scores from conflicts needing review', () => {
  const summary = summarizeOfflineScoreQueue([
    { status: 'pending' },
    { status: 'failed' },
    { status: 'syncing' },
    { status: 'conflict' },
    { status: 'synced' },
    { status: 'archived' },
  ]);

  assert.deepEqual(summary, {
    pending: 1,
    syncing: 1,
    failed: 1,
    conflict: 1,
    synced: 1,
    archived: 1,
    retryable: 2,
    unresolved: 4,
  });
});

test('archiving a reviewed conflict preserves its local score and never makes it retryable', () => {
  enqueueScore({
    id: 'score-conflict',
    userId: 'referee-a',
    kind: 'kyorugi',
    competitionId: 'event-1',
    pairingId: 'pairing-1',
    payload: { red_score: 6, blue_score: 3 },
    pairing: { id: 'pairing-1', status: 'completed' },
  });
  updateQueuedScore('referee-a', 'score-conflict', {
    status: 'conflict',
    errorMessage: 'Le résultat officiel a changé.',
  });

  const archived = archiveQueuedScoreAfterConflictReview('referee-a', 'score-conflict', {
    auditId: '00000000-0000-0000-0000-000000000003',
    archivedAt: new Date().toISOString(),
  });
  assert.equal(archived?.status, 'archived');
  assert.equal(archived?.payload.red_score, 6);
  assert.match(archived?.archiveNote ?? '', /vérifié par l’arbitre/i);
  assert.ok(archived?.archivedAt);
  assert.equal(archiveQueuedScoreAfterConflictReview('referee-a', 'score-conflict', {
    auditId: '00000000-0000-0000-0000-000000000003',
    archivedAt: new Date().toISOString(),
  }), null);
  assert.equal(archiveQueuedScoreAfterConflictReview('referee-b', 'score-conflict', {
    auditId: '00000000-0000-0000-0000-000000000003',
    archivedAt: new Date().toISOString(),
  }), null);

  const reloadedQueue = getQueue('referee-a');
  assert.equal(reloadedQueue[0].status, 'archived');
  assert.equal(reloadedQueue[0].payload.blue_score, 3);
  assert.deepEqual(summarizeOfflineScoreQueue(reloadedQueue), {
    pending: 0,
    syncing: 0,
    failed: 0,
    conflict: 0,
    synced: 0,
    archived: 1,
    retryable: 0,
    unresolved: 0,
  });
});

test('removing cached reference data does not delete unsynced scores', () => {
  enqueueScore({
    id: 'score-pending',
    userId: 'referee-a',
    kind: 'poomsae',
    competitionId: 'event-1',
    pairingId: 'pairing-1',
    payload: { total: 18.3 },
    pairing: { id: 'pairing-1' },
  });
  cachePairings('referee-a', 'event-1', 'poomsae', [{ id: 'pairing-1' }]);
  cachePairings('referee-b', 'event-1', 'poomsae', [{ id: 'pairing-2' }]);

  clearOfflineScoreCachesForUser('referee-a');

  assert.deepEqual(getQueue('referee-a').map((item) => item.id), ['score-pending']);
  assert.deepEqual(readCachedPairings('referee-a', 'event-1', 'poomsae'), []);
  assert.deepEqual(readCachedPairings('referee-b', 'event-1', 'poomsae'), [{ id: 'pairing-2' }]);
});

test('storage quota errors do not report a score as queued', () => {
  localStorage.failWrites = true;

  assert.throws(() => enqueueScore({
    id: 'score-not-saved',
    userId: 'referee-a',
    kind: 'kyorugi',
    competitionId: 'event-1',
    pairingId: 'pairing-1',
    payload: { red: 1 },
    pairing: { id: 'pairing-1' },
  }), /n’a pas pu conserver le score/i);
  assert.deepEqual(getQueue('referee-a'), []);
});

test('corrupt score queues stay on the device and block a false empty result', () => {
  const key = 'tkd365-offline-score-v2:referee-a:queue';
  const corrupt = '{"broken":';
  localStorage.setItem(key, corrupt);

  assert.throws(() => getQueue('referee-a'), /file locale de scores est illisible/i);
  assert.equal(localStorage.getItem(key), corrupt);
});

test('corrupt competition attendance queues are preserved and cannot be replaced', () => {
  const key = 'tkd365-competition-day-attendance-v1:official-a';
  const corrupt = '{"broken":';
  localStorage.setItem(key, corrupt);

  assert.throws(() => readCompetitionDayAttendanceQueue('official-a'), /file locale de pointage est illisible/i);
  assert.throws(() => writeCompetitionDayAttendanceQueue('official-a', []), /file locale de pointage est illisible/i);
  assert.equal(localStorage.getItem(key), corrupt);
});

test('competition attendance queue survives reload and stays account-scoped', () => {
  const action = {
    id: 'attendance-1',
    userId: 'official-a',
    competitionId: 'event-1',
    participantId: 'athlete-1',
    source: 'athlete_competition_entries',
    discipline: 'kyorugi',
    status: 'checked_in',
    baseExists: false,
    baseStatus: null,
    baseMarkedAt: null,
    createdAt: new Date().toISOString(),
    state: 'pending',
  };
  writeCompetitionDayAttendanceQueue('official-a', [action]);

  assert.deepEqual(readCompetitionDayAttendanceQueue('official-a'), [action]);
  assert.deepEqual(readCompetitionDayAttendanceQueue('official-b'), []);
});

test('attendance storage quota errors leave the action unsaved', () => {
  localStorage.failWrites = true;

  assert.throws(() => writeCompetitionDayAttendanceQueue('official-a', [{
    id: 'attendance-not-saved',
    userId: 'official-a',
    competitionId: 'event-1',
    participantId: 'athlete-1',
    source: 'athlete_competition_entries',
    discipline: 'kyorugi',
    status: 'checked_in',
    baseExists: false,
    baseStatus: null,
    baseMarkedAt: null,
    createdAt: new Date().toISOString(),
    state: 'pending',
  }]), /n’a pas pu conserver le pointage/i);

  assert.equal(localStorage.getItem('tkd365-competition-day-attendance-v1:official-a'), null);
});

test('slot score retries keep conflicts and reject a duplicate slot submission', () => {
  const score = {
    id: 'slot-1',
    userId: 'referee-a',
    competitionId: 'event-1',
    slotId: 'slot-1',
    slot: { id: 'slot-1' },
    payload: { winner: 'red' },
    createdAt: new Date().toISOString(),
  };
  enqueueSlotScore(score);

  assert.throws(() => enqueueSlotScore({ ...score, payload: { winner: 'blue' } }), /déjà en attente/i);

  updateQueuedSlotScore('referee-a', 'slot-1', {
    status: 'conflict',
    errorMessage: 'Le créneau a déjà été validé.',
  });

  const reloaded = getQueuedSlotScores('referee-a');
  assert.equal(reloaded.length, 1);
  assert.equal(reloaded[0].status, 'conflict');
  assert.deepEqual(reloaded[0].payload, { winner: 'red' });
});
