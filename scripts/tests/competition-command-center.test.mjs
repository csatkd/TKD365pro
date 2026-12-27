import test from 'node:test';
import assert from 'node:assert/strict';
import {
  readCommandRows, readCommandCount, sameCommandScope, validCommandSession,
  validCommandSlot, commandProgress, commandSchedule, commandTime,
} from '../../artifacts/tkd365pro/src/lib/competitionCommandCenter.ts';

const scope = { ownerId: 'user-a', competitionId: 'comp-a' };
const slot = (id, overrides = {}) => ({
  id, competition_id: 'comp-a', tatami_number: 1, category_name: 'Senior',
  match_id: id, red_athlete: 'Rouge', blue_athlete: 'Bleu', round_name: 'Finale',
  scheduled_time: '2026-12-27T09:00:00Z', slot_status: 'scheduled', called_at: null, ...overrides,
});
const category = (id, name, comp_type) => ({ id, competition_id: 'comp-a', name, comp_type });
const session = (id, overrides = {}) => ({
  id, competition_id: 'comp-a', tatami_number: 1, tatami_status: 'active', is_running: true, ...overrides,
});
const now = '2026-12-27T09:10:00Z';
const read = (rows, count = rows.length, error = null) => async (from, to) => ({ data: rows.slice(from, to + 1), count, error });

test('scope excludes another account or competition and missing selections', () => {
  assert.equal(sameCommandScope(scope, { ...scope }), true);
  assert.equal(sameCommandScope(scope, { ...scope, ownerId: 'user-b' }), false);
  assert.equal(sameCommandScope(scope, { ...scope, competitionId: 'comp-b' }), false);
  assert.equal(sameCommandScope(scope, null), false);
});
test('verified empty source is distinct from failed or unavailable source', async () => {
  assert.deepEqual(await readCommandRows(read([]), () => true), { ok: true, data: [] });
  assert.equal((await readCommandRows(read([], 0, 'denied'), () => true)).ok, false);
  assert.equal((await readCommandRows(read([], null), () => true)).ok, false);
});
test('pagination retrieves all rows in order before returning success', async () => {
  const rows = ['a','b','c','d','e'].map(id => slot(id));
  assert.deepEqual(await readCommandRows(read(rows), row => validCommandSlot(row, 'comp-a'), 2), { ok: true, data: rows });
});
test('pagination detects short or truncated responses', async () => {
  assert.equal((await readCommandRows(read([slot('a')], 3), () => true, 2)).ok, false);
});
test('pagination detects count changes between pages', async () => {
  assert.equal((await readCommandRows(async from => ({ data: [slot(String(from))], count: from ? 3 : 2, error: null }), () => true, 1)).ok, false);
});
test('pagination rejects duplicate records and records from a foreign competition', async () => {
  assert.equal((await readCommandRows(read([slot('a'), slot('a')]), () => true, 1)).ok, false);
  assert.equal((await readCommandRows(read([slot('a', { competition_id: 'comp-b' })]), row => validCommandSlot(row, 'comp-a'))).ok, false);
});
test('pagination caps excessively large data sets without returning a partial count', async () => {
  assert.equal((await readCommandRows(read([slot('a'), slot('b')]), () => true, 1, 1)).ok, false);
});
test('count distinguishes zero, rejection, missing count and fractional count', async () => {
  assert.deepEqual(await readCommandCount(async () => ({ count: 0, error: null })), { ok: true, data: 0 });
  for (const count of [null, -1, 2.5, NaN]) assert.equal((await readCommandCount(async () => ({ count, error: null }))).ok, false);
  assert.equal((await readCommandCount(async () => { throw Error('network'); })).ok, false);
  assert.equal((await readCommandCount(async () => ({ count: 0, error: 'denied' }))).ok, false);
});
test('session and slot validation reject foreign and unexpected statuses', () => {
  assert.equal(validCommandSession(session('a'), 'comp-a'), true);
  assert.equal(validCommandSession(session('a', { tatami_number: 0 }), 'comp-a'), false);
  assert.equal(validCommandSession(session('a', { tatami_status: 'other' }), 'comp-a'), false);
  assert.equal(validCommandSlot(slot('a', { slot_status: 'other' }), 'comp-a'), false);
  assert.equal(validCommandSlot(slot('a', { tatami_number: null }), 'comp-a'), true);
});
test('empty progress has no fictitious completion rate', () => {
  const result = commandProgress([], []);
  assert.deepEqual(result.total, { total: 0, completed: 0, inProgress: 0, pending: 0, cancelled: 0 });
  assert.equal(result.completionPercent, null);
});
test('completed, active and scheduled slots count; cancelled slots excluded from denominator', () => {
  const slots = [slot('a', { slot_status: 'completed' }), slot('b', { slot_status: 'in_progress' }), slot('c'), slot('d', { slot_status: 'cancelled' })];
  const result = commandProgress(slots, [category('1', 'Senior', 'Combat')]);
  assert.deepEqual(result.total, { total: 3, completed: 1, inProgress: 1, pending: 1, cancelled: 1 });
  assert.equal(result.completionPercent, 33);
  assert.equal(result.disciplines.find(d => d.discipline === 'kyorugi').total, 3);
});
test('unmapped, ambiguous and unavailable categories are not assigned by guess', () => {
  const slots = [slot('a'), slot('b', { category_name: 'Poomsae libre' })];
  const result = commandProgress(slots, [category('1', 'Senior', 'Combat'), category('2', 'Senior', 'Poomsae')]);
  assert.equal(result.disciplines.find(d => d.discipline === 'unknown').total, 2);
  assert.equal(commandProgress(slots, null).disciplines.find(d => d.discipline === 'unknown').total, 2);
});
test('delay is computed only for still-scheduled slots at the selected threshold', () => {
  const entries = [slot('delayed'), slot('future', { scheduled_time: '2026-12-27T09:11:00Z' }), slot('active', { slot_status: 'in_progress' }), slot('completed', { slot_status: 'completed' }), slot('cancel', { slot_status: 'cancelled' })];
  const result = commandSchedule(entries, [session('s')], now, 10);
  assert.deepEqual(result.delayed.map(s => s.id), ['delayed']);
  assert.equal(commandSchedule(entries, [], now, 15).delayed.length, 0);
});
test('timezone-less local scheduling uses Abidjan UTC, regardless of browser timezone', () => {
  assert.equal(commandTime('2026-12-27 09:00:00'), commandTime('2026-12-27T09:00:00Z'));
  assert.equal(commandTime('2026-12-27T10:00:00+01:00'), commandTime('2026-12-27T09:00:00Z'));
});
test('unknown time and missing tatami shown as distinct alerts, not fictitious delays', () => {
  const result = commandSchedule([slot('bad', { scheduled_time: 'invalid' }), slot('missing', { tatami_number: null })], [], now, 10);
  assert.equal(result.invalidTime.length, 1);
  assert.equal(result.unassigned.length, 1);
  assert.deepEqual(result.delayed.map(s => s.id), ['missing']);
  assert.ok(result.alerts.some(a => a.id === 'unassigned'));
  assert.ok(result.alerts.some(a => a.id === 'invalid-time'));
});
test('duplicate active or conflicting calls generate critical alerts', () => {
  for (const entries of [
    [slot('a', { slot_status: 'in_progress' }), slot('b', { slot_status: 'in_progress' })],
    [slot('a', { called_at: now }), slot('b', { called_at: now })],
    [slot('a', { slot_status: 'in_progress' }), slot('b', { called_at: now })],
  ]) {
    const result = commandSchedule(entries, [session('s')], now, 10);
    assert.ok(result.alerts.some(a => a.id === 'conflict-1' && a.severity === 'critical'));
  }
});
test('an active slot without an available session is flagged only if sessions were read', () => {
  const entries = [slot('a', { slot_status: 'in_progress' })];
  assert.ok(commandSchedule(entries, [], now, 10).alerts.some(a => a.id === 'missing-session-1'));
  assert.ok(commandSchedule(entries, [session('s', { tatami_status: 'closed' })], now, 10).alerts.some(a => a.id === 'missing-session-1'));
  assert.ok(!commandSchedule(entries, null, now, 10).alerts.some(a => a.id === 'missing-session-1'));
});
test('duplicate session numbers visibly flagged', () => {
  assert.ok(commandSchedule([], [session('s1'), session('s2')], now, 10).alerts.some(a => a.id === 'duplicate-session-1'));
});
test('missing called_at information cannot imply that calls are verified', () => {
  const entry = slot('a'); delete entry.called_at;
  const result = commandSchedule([entry], [], now, 10);
  assert.equal(result.callDataKnown, false);
  assert.ok(result.alerts.some(a => a.id === 'call-data'));
});
test('empty authentic input produces no invented incidents or sessions', () => {
  const result = commandSchedule([], [], now, 10);
  assert.equal(result.alerts.length, 0);
  assert.equal(result.queues.length, 0);
  assert.equal(result.upcoming.length, 0);
});
