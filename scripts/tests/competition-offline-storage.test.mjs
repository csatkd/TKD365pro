import assert from 'node:assert/strict';
import test, { afterEach, beforeEach } from 'node:test';

import {
  clearCompetitionSnapshotsForUser,
  readCompetitionSnapshot,
  writeCompetitionSnapshot,
} from '../../artifacts/tkd365pro/src/lib/competitionOfflineStore.ts';
import {
  appendCompetitionDayAttendanceActions,
  readCompetitionDayAttendanceQueue,
  updateCompetitionDayAttendanceAction,
  writeCompetitionDayAttendanceQueue,
} from '../../artifacts/tkd365pro/src/lib/competitionDayOfflineAttendance.ts';
import {
  appendUnifiedCheckinOfflineActions,
  readUnifiedCheckinOfflineQueue,
  updateUnifiedCheckinOfflineAction,
} from '../../artifacts/tkd365pro/src/lib/unifiedCheckinOfflineQueue.ts';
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

function unifiedCheckinAction(id, userId = 'official-a', type = 'checkin') {
  return {
    id,
    userId,
    type,
    entryId: `entry-${id}`,
    athleteName: `Athlète ${id}`,
    athleteLicense: `LIC-${id}`,
    competitionId: 'event-1',
    payload: type === 'checkin'
      ? { attendance_status: 'present' }
      : { weigh_in_status: 'passed', measured_weight: 56, category_confirmed: true },
    timestamp: new Date().toISOString(),
    status: 'pending',
    attempts: 0,
    base: type === 'checkin'
      ? { attendanceStatus: null, attendanceCheckedAt: null }
      : { weighInExists: false, weighInStatus: null, measuredWeight: null, categoryConfirmed: null },
  };
}

function competitionDayAttendanceAction(id, userId = 'official-a') {
  return {
    id,
    userId,
    competitionId: 'event-1',
    participantId: `athlete-${id}`,
    source: 'athlete_competition_entries',
    discipline: 'kyorugi',
    status: 'checked_in',
    baseExists: false,
    baseStatus: null,
    baseMarkedAt: null,
    createdAt: new Date().toISOString(),
    state: 'pending',
  };
}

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

test('concurrent offline score submissions keep separate actions when one conflicts', async () => {
  await Promise.all([
    Promise.resolve().then(() => enqueueScore({
      id: 'score-concurrent-1',
      userId: 'referee-a',
      kind: 'kyorugi',
      competitionId: 'event-1',
      pairingId: 'pairing-1',
      payload: { red: 4, blue: 2 },
      pairing: { id: 'pairing-1', status: 'in_progress' },
    })),
    Promise.resolve().then(() => enqueueScore({
      id: 'score-concurrent-2',
      userId: 'referee-a',
      kind: 'poomsae',
      competitionId: 'event-1',
      pairingId: 'pairing-2',
      payload: [{ total: 18.4 }],
      pairing: { id: 'pairing-2', status: 'in_progress' },
    })),
  ]);
  updateQueuedScore('referee-a', 'score-concurrent-1', { status: 'conflict', errorMessage: 'Résultat serveur différent' });

  assert.deepEqual(
    getQueue('referee-a').map(({ id, status }) => [id, status]),
    [['score-concurrent-1', 'conflict'], ['score-concurrent-2', 'pending']],
  );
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

test('a malformed score queue row is preserved instead of being filtered and overwritten', () => {
  const key = 'tkd365-offline-score-v2:referee-a:queue';
  const corrupt = JSON.stringify([{ id: 'partial-score', userId: 'referee-a' }]);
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

test('a malformed competition attendance row is preserved and blocks queue writes', () => {
  const key = 'tkd365-competition-day-attendance-v1:official-a';
  const corrupt = JSON.stringify([{ id: 'partial-attendance', userId: 'official-a' }]);
  localStorage.setItem(key, corrupt);

  assert.throws(() => readCompetitionDayAttendanceQueue('official-a'), /file locale de pointage est illisible/i);
  assert.throws(() => appendCompetitionDayAttendanceActions('official-a', [competitionDayAttendanceAction('attendance-1')]), /file locale de pointage est illisible/i);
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

test('concurrent unified check-in appends and sync updates keep every action', async () => {
  await Promise.all([
    Promise.resolve().then(() => appendUnifiedCheckinOfflineActions('official-a', [unifiedCheckinAction('checkin-1')])),
    Promise.resolve().then(() => appendUnifiedCheckinOfflineActions('official-a', [unifiedCheckinAction('checkin-2')])),
  ]);
  updateUnifiedCheckinOfflineAction('official-a', 'checkin-1', { status: 'syncing' });
  appendUnifiedCheckinOfflineActions('official-a', [unifiedCheckinAction('weighin-1', 'official-a', 'weighin')]);
  updateUnifiedCheckinOfflineAction('official-a', 'checkin-1', { status: 'conflict', errorMessage: 'Serveur modifié' });

  assert.deepEqual(
    readUnifiedCheckinOfflineQueue('official-a').map(({ id, type, status }) => [id, type, status]),
    [['checkin-1', 'checkin', 'conflict'], ['checkin-2', 'checkin', 'pending'], ['weighin-1', 'weighin', 'pending']],
  );
});

test('a corrupt unified check-in queue is preserved and blocks new actions', () => {
  const key = 'tkd365-unified-checkin-offline-v2:official-a';
  const corrupt = '{"broken":';
  localStorage.setItem(key, corrupt);

  assert.throws(() => readUnifiedCheckinOfflineQueue('official-a'), /file locale est illisible/i);
  assert.throws(() => appendUnifiedCheckinOfflineActions('official-a', [unifiedCheckinAction('checkin-1')]), /file locale est illisible/i);
  assert.equal(localStorage.getItem(key), corrupt);
});

test('a malformed unified check-in row is preserved and blocks queue updates', () => {
  const key = 'tkd365-unified-checkin-offline-v2:official-a';
  const corrupt = JSON.stringify([{ id: 'partial-checkin', userId: 'official-a' }]);
  localStorage.setItem(key, corrupt);

  assert.throws(() => readUnifiedCheckinOfflineQueue('official-a'), /file locale est illisible/i);
  assert.throws(() => appendUnifiedCheckinOfflineActions('official-a', [unifiedCheckinAction('checkin-1')]), /file locale est illisible/i);
  assert.equal(localStorage.getItem(key), corrupt);
});

test('concurrent competition-day check-ins keep both rows through a server conflict', async () => {
  await Promise.all([
    Promise.resolve().then(() => appendCompetitionDayAttendanceActions('official-a', [competitionDayAttendanceAction('attendance-1')])),
    Promise.resolve().then(() => appendCompetitionDayAttendanceActions('official-a', [competitionDayAttendanceAction('attendance-2')])),
  ]);
  updateCompetitionDayAttendanceAction('official-a', 'attendance-1', { state: 'syncing' });
  appendCompetitionDayAttendanceActions('official-a', [competitionDayAttendanceAction('attendance-3')]);
  updateCompetitionDayAttendanceAction('official-a', 'attendance-1', { state: 'conflict', errorMessage: 'Serveur modifié' });

  assert.deepEqual(
    readCompetitionDayAttendanceQueue('official-a').map(({ id, state }) => [id, state]),
    [['attendance-1', 'conflict'], ['attendance-2', 'pending'], ['attendance-3', 'pending']],
  );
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
