import assert from 'node:assert/strict';
import test, { beforeEach, afterEach } from 'node:test';
import {
  PRECOMPETITION_CHECK_IDS, CHECK_CATALOG, activeAnomalies, anomalyBookKey,
  classifyCheck, completeCount, completeRows, completeObservation, emptyAnomalyBook,
  filterAnomalies, parseAnomalyBook, persistFollowed, precompetitionDecision,
  readAnomalyBook, reconcileAnomalyBook, recordAnomalyObservation, sameValidationScope, setFollowed,
} from '../../artifacts/tkd365pro/src/lib/precompetitionAnomalies.ts';

const scope = { ownerId: 'staff:1', competitionId: 'event/1' };
const date1 = '2026-12-26T08:00:00.000Z';
const date2 = '2026-12-26T09:00:00.000Z';
const date3 = '2026-12-27T10:00:00.000Z';
const date4 = '2026-12-27T11:00:00.000Z';

function observation(date, overrides = {}, scopeOverride = scope) {
  return {
    ...scopeOverride,
    checkedAt: date,
    checks: PRECOMPETITION_CHECK_IDS.map(id => ({
      id, status: 'ok', source: 'verified', detail: 'Private fixture from live query',
      ...overrides[id],
    })),
  };
}

function localStorageFixture() {
  const data = new Map();
  return {
    failWrites: false,
    reads: 0,
    writes: 0,
    getItem(key) { this.reads++; return data.get(key) ?? null; },
    setItem(key, value) {
      if (this.failWrites) throw new Error('QuotaExceededError');
      this.writes++;
      data.set(key, String(value));
    },
  };
}

const originalWindow = globalThis.window;
let storage;
beforeEach(() => {
  storage = localStorageFixture();
  globalThis.window = { localStorage: storage };
});
afterEach(() => {
  if (originalWindow === undefined) delete globalThis.window;
  else globalThis.window = originalWindow;
});

test('six check identifiers have correction links and an actionable recommendation', () => {
  assert.equal(PRECOMPETITION_CHECK_IDS.length, 6);
  for (const id of PRECOMPETITION_CHECK_IDS) {
    assert.match(CHECK_CATALOG[id].href, /^\/[a-z-]+$/);
    assert.ok(CHECK_CATALOG[id].action.length > 15);
  }
});
test('a complete verified scan yields an indicative GO only with OK or warnings', () => {
  const normal = observation(date1);
  assert.equal(completeObservation(normal.checks), true);
  assert.equal(precompetitionDecision(normal.checks), 'go');
  assert.equal(precompetitionDecision(observation(date1, { medical: { status: 'warning' } }).checks), 'go');
  assert.equal(precompetitionDecision(observation(date1, { payments: { status: 'error' } }).checks), 'no-go');
  assert.equal(precompetitionDecision(observation(date1, { tatami: { status: 'error', source: 'unavailable' } }).checks), 'no-go');
});
test('missing result, duplicate or in-flight check never reports GO', () => {
  const { checks } = observation(date1);
  assert.equal(precompetitionDecision(checks.slice(1)), null);
  assert.equal(precompetitionDecision([...checks.slice(1), checks[1]]), null);
  assert.equal(precompetitionDecision(observation(date1, { weighIn: { status: 'loading' } }).checks), null);
  assert.throws(() => reconcileAnomalyBook(emptyAnomalyBook(scope), { ...observation(date1), checks: checks.slice(1) }), /incomplète/);
});
test('an unverified OK or warning becomes unavailable rather than clearing the check', () => {
  assert.equal(classifyCheck({ id: 'medical', status: 'ok', detail: '' }), 'unavailable');
  assert.equal(classifyCheck({ id: 'medical', status: 'warning', source: 'unavailable', detail: '' }), 'unavailable');
  assert.equal(precompetitionDecision(observation(date1, { medical: { status: 'ok', source: undefined } }).checks), 'no-go');
});
test('exact counts and truncated rows are never treated as complete data', () => {
  assert.equal(completeCount(0), true);
  assert.equal(completeCount(null), false);
  assert.equal(completeCount(-1), false);
  assert.equal(completeCount(NaN), false);
  assert.equal(completeCount(1.5), false);
  assert.equal(completeRows([], 0), true);
  assert.equal(completeRows(null, 0), false);
  assert.equal(completeRows([{}], 2), false);
  assert.equal(completeRows([{}], null), false);
  assert.equal(completeRows([{}], 1), true);
});
test('repeated observations preserve first detection and update only verified date for unchanged status', () => {
  let book = reconcileAnomalyBook(emptyAnomalyBook(scope), observation(date1, { payments: { status: 'error' } }));
  assert.equal(book.records.length, 1);
  book = setFollowed(book, 'payments', true);
  book = reconcileAnomalyBook(book, observation(date2, { payments: { status: 'error' } }));
  const record = book.records[0];
  assert.deepEqual(record, {
    id: 'payments', state: 'blocking', openedAt: date1,
    lastObservedAt: date2, lastChangedAt: date1, followed: true,
  });
});
test('a failed read keeps a followed anomaly active; only verified OK clears it', () => {
  let book = recordAnomalyObservation(observation(date1, { tatami: { status: 'error' } }));
  book = persistFollowed(scope, 'tatami', true);
  book = recordAnomalyObservation(observation(date2, { tatami: { status: 'error', source: 'unavailable' } }));
  assert.equal(activeAnomalies(book)[0].state, 'unavailable');
  assert.equal(activeAnomalies(book)[0].followed, true);
  assert.equal(activeAnomalies(book)[0].lastChangedAt, date2);
  book = recordAnomalyObservation(observation(date3));
  assert.equal(activeAnomalies(book).length, 0);
  assert.equal(book.records[0].state, 'cleared');
  assert.equal(book.records[0].followed, false);
  book = recordAnomalyObservation(observation(date4, { tatami: { status: 'error' } }));
  assert.equal(book.records[0].openedAt, date4);
  assert.equal(book.records[0].followed, false);
});
test('priority, oldest update, oldest detection, and personal filters produce the expected triage', () => {
  let book = reconcileAnomalyBook(emptyAnomalyBook(scope), observation(date1, { payments: { status: 'error' }, medical: { status: 'warning' } }));
  book = reconcileAnomalyBook(book, observation(date2, { payments: { status: 'error' }, medical: { status: 'warning' }, referees: { status: 'error', source: 'unavailable' } }));
  book = reconcileAnomalyBook(book, observation(date3, { payments: { status: 'error', source: 'unavailable' }, medical: { status: 'warning' }, referees: { status: 'error', source: 'unavailable' } }));
  book = setFollowed(book, 'medical', true);
  assert.deepEqual(filterAnomalies(book, 'all', 'priority').map(x => x.id), ['payments', 'referees', 'medical']);
  assert.deepEqual(filterAnomalies(book, 'all', 'oldest-change').map(x => x.id), ['medical', 'referees', 'payments']);
  assert.deepEqual(filterAnomalies(book, 'all', 'oldest-open').map(x => x.id), ['payments', 'medical', 'referees']);
  assert.deepEqual(filterAnomalies(book, 'mine', 'priority').map(x => x.id), ['medical']);
  assert.deepEqual(filterAnomalies(book, 'unavailable', 'priority').map(x => x.id), ['payments', 'referees']);
});
test('a stale or duplicate scan cannot replace a newer observation or follow flag', () => {
  recordAnomalyObservation(observation(date2, { payments: { status: 'error' } }));
  persistFollowed(scope, 'payments', true);
  const raw = storage.getItem(anomalyBookKey(scope));
  const stale = recordAnomalyObservation(observation(date1));
  const duplicate = recordAnomalyObservation(observation(date2));
  assert.equal(stale.records[0].state, 'blocking');
  assert.equal(duplicate.records[0].followed, true);
  assert.equal(storage.getItem(anomalyBookKey(scope)), raw);
});
test('personal following never clears or changes an official verification status', () => {
  recordAnomalyObservation(observation(date1, { payments: { status: 'error' } }));
  const before = readAnomalyBook(scope);
  const followed = persistFollowed(scope, 'payments', true);
  assert.deepEqual(followed.records[0], { ...before.records[0], followed: true });
  const unfollowed = persistFollowed(scope, 'payments', false);
  assert.deepEqual(unfollowed, before);
});
test('storage keys and active data are isolated by account and competition', () => {
  const secondUser = { ...scope, ownerId: 'staff:2' };
  const secondCompetition = { ...scope, competitionId: 'event/2' };
  recordAnomalyObservation(observation(date1, { payments: { status: 'error' } }));
  assert.equal(anomalyBookKey(scope), 'tkd365-precompetition-anomalies-v1:staff%3A1:event%2F1');
  assert.equal(readAnomalyBook(secondUser).records.length, 0);
  assert.equal(readAnomalyBook(secondCompetition).records.length, 0);
  assert.equal(sameValidationScope(scope, secondUser), false);
  assert.equal(sameValidationScope(scope, secondCompetition), false);
  assert.equal(sameValidationScope(scope, scope), true);
  assert.throws(() => reconcileAnomalyBook(readAnomalyBook(scope), observation(date2, {}, secondCompetition)), /autre compte/);
});
test('only identifiers, status and timestamps are persisted, not live details or icons', () => {
  recordAnomalyObservation(observation(date1, { medical: { status: 'error', detail: 'Private medical fixture' } }));
  const raw = storage.getItem(anomalyBookKey(scope));
  assert.equal(raw.includes('Private'), false);
  assert.deepEqual(Object.keys(JSON.parse(raw)).sort(), ['checkedAt', 'competitionId', 'ownerId', 'records', 'version']);
});
test('corrupt or wrong-scope records are retained and cannot be replaced by a new scan', () => {
  const key = anomalyBookKey(scope);
  for (const raw of ['{broken', JSON.stringify({ ...emptyAnomalyBook({ ...scope, ownerId: 'other' }), checkedAt: date1 })]) {
    storage.setItem(key, raw);
    assert.throws(() => readAnomalyBook(scope), /illisible/);
    assert.throws(() => recordAnomalyObservation(observation(date2)), /illisible/);
    assert.throws(() => persistFollowed(scope, 'payments', true), /illisible/);
    assert.equal(storage.getItem(key), raw);
  }
});
test('malformed date or duplicate anomaly id refuses stored history', () => {
  const book = reconcileAnomalyBook(emptyAnomalyBook(scope), observation(date1, { tatami: { status: 'error' } }));
  assert.throws(() => parseAnomalyBook(JSON.stringify({ ...book, records: [book.records[0], book.records[0]] }), scope));
  assert.throws(() => parseAnomalyBook(JSON.stringify({ ...book, records: [{ ...book.records[0], openedAt: 'invalid' }] }), scope));
});
test('storage quota failure leaves previous records intact and does not report a saved follow', () => {
  recordAnomalyObservation(observation(date1, { payments: { status: 'error' } }));
  const key = anomalyBookKey(scope);
  const raw = storage.getItem(key);
  storage.failWrites = true;
  assert.throws(() => recordAnomalyObservation(observation(date2)), /pas pu être enregistré/);
  assert.throws(() => persistFollowed(scope, 'payments', true), /pas pu être enregistrée/);
  assert.equal(storage.getItem(key), raw);
});
test('no authenticated scope means no storage read', () => {
  const reads = storage.reads;
  assert.throws(() => readAnomalyBook({ ...scope, ownerId: '' }), /Aucun compte/);
  assert.equal(storage.reads, reads);
});
