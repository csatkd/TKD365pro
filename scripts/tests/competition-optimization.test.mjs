import test from 'node:test';
import assert from 'node:assert/strict';
import { commandCatalogueForOwner, commandCallVerified, commandSchedule } from '../../artifacts/tkd365pro/src/lib/competitionCommandCenter.ts';
import { buildTatamiQueues } from '../../artifacts/tkd365pro/src/lib/tatamiQueue.ts';
import { canRenderRoleGettingStarted, getRoleGettingStartedStorageKey, loadRoleGettingStartedProgress, saveRoleGettingStartedProgress } from '../../artifacts/tkd365pro/src/lib/roleGettingStartedProgress.ts';

const observedAt = '2027-01-01T09:10:00Z';
const slot = (id, patch = {}) => ({
  id, competition_id: 'fixture', tatami_number: 1, match_id: id, category_name: 'Test',
  red_athlete: 'R', blue_athlete: 'B', round_name: 'Test',
  scheduled_time: '2027-01-01T09:00:00Z', slot_status: 'scheduled', called_at: null, ...patch,
});
const schedule = (rows, sessions = []) => commandSchedule(rows, sessions, observedAt, 10);

test('catalogue remains scoped to the authenticated owner, including missing owner or catalogue', () => {
  const result = { ok: true, data: [{ id: 'fixture' }] };
  const cached = { ownerId: 'a', result };
  assert.equal(commandCatalogueForOwner('a', cached), result);
  for (const id of ['b', '', undefined, null]) assert.equal(commandCatalogueForOwner(id, cached), null);
  assert.equal(commandCatalogueForOwner('a', null), null);
  const failed = { ok: false, reason: 'unavailable' };
  assert.equal(commandCatalogueForOwner('a', { ownerId: 'a', result: failed }), failed);
});

test('onboarding never renders stale account or role state or a missing guide', () => {
  const key = getRoleGettingStartedStorageKey('a', 'staff');
  assert.equal(canRenderRoleGettingStarted('a', 'staff', true, key), true);
  assert.equal(canRenderRoleGettingStarted('b', 'staff', true, key), false);
  assert.equal(canRenderRoleGettingStarted('a', 'coach', true, key), false);
  assert.equal(canRenderRoleGettingStarted('a', 'staff', false, key), false);
  assert.equal(canRenderRoleGettingStarted(undefined, 'staff', true, key), false);
});
test('duplicate stored onboarding steps cannot falsely complete the guide; read does not write', () => {
  const key = getRoleGettingStartedStorageKey('a', 'staff');
  const raw = JSON.stringify({ completedStepIds: ['first', 'first', 'first', 'obsolete', 42] });
  const data = new Map([[key, raw]]);
  let writes = 0;
  const storage = { getItem: k => data.get(k) ?? null, setItem: (k, v) => { writes++; data.set(k,v); } };
  assert.deepEqual(loadRoleGettingStartedProgress(storage, 'a', 'staff', ['first','second','third']), { completedStepIds: ['first'], storageAvailable: true });
  assert.equal(writes, 0);
  assert.equal(data.get(key),raw);
  assert.equal(saveRoleGettingStartedProgress(storage, 'a', 'staff', ['first','first','second']),true);
  assert.deepEqual(JSON.parse(data.get(key)).completedStepIds,['first','second']);
  assert.equal(writes,1);
});

test('queue groups in ascending order, keeps cancelled-only tatamis and ignores nonfinite numbers', () => {
  const rows = [slot('x',{tatami_number:3,slot_status:'cancelled'}),slot('b',{tatami_number:2}),slot('a'),slot('invalid',{tatami_number:NaN})];
  const before = structuredClone(rows);
  const result = buildTatamiQueues(rows);
  assert.deepEqual(result.map(q=>q.tatamiNumber),[1,2,3]);
  assert.deepEqual(result.map(q=>q.next?.id ?? null),['a','b',null]);
  assert.deepEqual(rows,before);
});
test('invalid times sort last, then matching identifier; called still takes precedence', () => {
  const rows = [slot('a',{scheduled_time:'invalid'}),slot('z'),slot('c'),slot('b',{scheduled_time:''})];
  const q = buildTatamiQueues(rows)[0];
  assert.equal(q.next.id,'c');
  assert.deepEqual(q.waiting.map(s=>s.id),['z','a','b']);
  const called = buildTatamiQueues([...rows,slot('p',{called_at:observedAt})])[0];
  assert.equal(called.next.id,'p');
  assert.equal(called.called.id,'p');
  assert.equal(called.conflict,false);
});
test('missing or malformed call data never counts as a verified call', () => {
  for(const value of [undefined,'','  ','bad-date',42,false]) assert.equal(commandCallVerified(slot('x',{called_at:value})),false);
  assert.equal(commandCallVerified(slot('x')),true);
  assert.equal(commandCallVerified(slot('x',{called_at:observedAt})),true);
  const missing = slot('missing'); delete missing.called_at;
  assert.equal(commandCallVerified(missing),false);
  const r = schedule([slot('bad',{called_at:'invalid'}),missing,slot('good',{tatami_number:2,called_at:observedAt})]);
  assert.equal(r.callDataKnown,false);
  assert.equal(r.queues[0].callDataKnown,false);
  assert.equal(r.queues[0].called,null);
  assert.equal(r.queues[0].conflict,false);
  assert.equal(r.queues[1].callDataKnown,true);
  assert.equal(r.queues[1].called.id,'good');
  assert.ok(r.alerts.some(a=>a.id==='call-data'));
});
test('historical rows do not invalidate known pending calls, real conflicts remain visible', () => {
  const old = slot('old',{slot_status:'completed'}); delete old.called_at;
  const cancelled = slot('cancelled',{slot_status:'cancelled'}); delete cancelled.called_at;
  const r = schedule([old,cancelled,slot('a',{called_at:observedAt}),slot('b',{called_at:observedAt})]);
  assert.equal(r.callDataKnown,true);
  assert.equal(r.queues[0].conflict,true);
  assert.ok(r.alerts.some(a=>a.id==='conflict-1'));
});
test('counts match per-tatami delays, invalid times, unassigned open slots and missing sessions', () => {
  const rows = [slot('a'),slot('b',{scheduled_time:'bad'}),slot('c',{tatami_number:2,called_at:observedAt}),slot('d',{tatami_number:null}),slot('e',{tatami_number:3,slot_status:'in_progress'})];
  const r = schedule(rows,[{tatami_number:2,tatami_status:'active'},{tatami_number:3,tatami_status:'closed'},{tatami_number:3,tatami_status:'closed'}]);
  assert.deepEqual(r.queues.map(q=>[q.tatamiNumber,q.delayed,q.invalidTime]),[[1,1,1],[2,1,0],[3,0,0]]);
  assert.deepEqual(r.invalidTime.map(s=>s.id),['b']);
  assert.deepEqual(r.unassigned.map(s=>s.id),['d']);
  assert.deepEqual(r.delayed.map(s=>s.id),['a','c','d']);
  assert.equal(r.upcoming.at(-1).id,'b');
  assert.ok(r.alerts.some(a=>a.id==='missing-session-3'));
  assert.ok(r.alerts.some(a=>a.id==='duplicate-session-3'));
  assert.ok(!r.alerts.some(a=>a.id==='missing-session-2'));
});
test('10,000 synthetic slots are covered exactly once and produce deterministic queues', () => {
  const rows = Array.from({ length: 10000 }, (_, i) => slot(String(i).padStart(5,'0'),{tatami_number: i%100+1,scheduled_time:new Date(Date.parse(observedAt)+(i%20)*60000).toISOString()}));
  const originalIds = rows.map(s=>s.id);
  const r = schedule(rows);
  assert.equal(r.queues.length,100);
  const ids = r.queues.flatMap(q=>[q.next,...q.waiting].map(s=>s.id));
  assert.equal(ids.length,10000);
  assert.equal(new Set(ids).size,10000);
  assert.deepEqual(r,schedule(rows));
  assert.deepEqual(rows.map(s=>s.id),originalIds);
  assert.equal(r.callDataKnown,true);
});
