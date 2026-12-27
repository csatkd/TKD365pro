import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCompetitionSupervision, inspectSupervisionJournal, appendSupervisionHistory,
} from '../../artifacts/tkd365pro/src/lib/competitionSupervision.ts';
import { manualPssJournalKey, beginManualPssAttempt, finishManualPssAttempt } from '../../artifacts/tkd365pro/src/lib/manualPssJournal.ts';

const now = Date.parse('2026-12-27T10:00:00Z');
const scope = { ownerId: 'owner-a', competitionId: '00000000-0000-4000-8000-000000000001' };
const other = '00000000-0000-4000-8000-000000000002';
const match = '00000000-0000-4000-8000-000000000003';
const attempt = '00000000-0000-4000-8000-000000000004';
const iso = at => new Date(at).toISOString();
const row = (overrides = {}) => ({ competition_id: scope.competitionId, id: 's1', tatami_number: 1, tatami_status: 'active', is_running: true, updated_at: iso(now), current_match_id: match, ...overrides });
const slot = (overrides = {}) => ({ competition_id: scope.competitionId, id: 'q1', tatami_number: 1, slot_status: 'in_progress', match_id: match, ...overrides });
const ok = data => ({ ok: true, data });
const snapshot = (overrides = {}) => ({ ...scope, observedAt: iso(now), readStartedAt: now - 1000, sessions: ok([row()]), slots: ok([slot()]), ...overrides });
const counts = { pending: 0, syncing: 0, failed: 0, conflict: 0 };
const local = (overrides = {}) => ({ ...scope, checkedAt: now, clearSince: now - 2000, online: true, status: 'clear', counts, unreadableKinds: [], ...overrides });
const journal = (overrides = {}) => ({ scope, checkedAt: now, status: 'clear', ...overrides });
const report = (overrides = {}) => buildCompetitionSupervision({ scope, snapshot: snapshot(), local: local(), journal: journal(), online: true, realtime: true, now, ...overrides });
const has = (r, id) => r.signals.some(s => s.id === id);

test('fresh scoped read, local checkpoint and empty journal yield no invented incidents', () => {
  const r = report();
  assert.equal(r.reading, 'fresh');
  assert.equal(r.transport, 'realtime');
  assert.equal(r.verdict, 'ready');
  assert.equal(r.rows[0].observation, 'recent');
  assert.equal(r.signals.length, 0);
  assert.deepEqual(r.queueCounts, counts);
});
test('offline, stale, future timestamp, malformed date and read errors suppress comparisons', () => {
  for (const input of [
    { online: false },
    { snapshot: snapshot({ observedAt: iso(now - 90001) }) },
    { snapshot: snapshot({ observedAt: iso(now + 1) }) },
    { snapshot: snapshot({ observedAt: 'invalid' }) },
    { readWarning: 'reconnect' },
  ]) {
    const r = report(input);
    assert.ok(['offline','stale'].includes(r.reading));
    assert.deepEqual(r.rows, []);
    assert.ok(has(r, 'read-' + r.reading));
  }
  assert.equal(report({online:false}).transport,'offline');
  assert.equal(report({realtime:false}).transport,'polling');
});
test('unavailable or out-of-scope source never generates apparent complete coverage', () => {
  for (const ss of [
    snapshot({ sessions: { ok: false, reason: 'test' } }),
    snapshot({ slots: { ok: false, reason: 'test' } }),
    snapshot({ sessions: ok([row({competition_id:other})]) }),
    snapshot({ slots: ok([slot({competition_id:other})]) }),
  ]) {
    const r = report({ snapshot: ss });
    assert.equal(r.reading,'partial');
    assert.equal(r.rows.length,0);
  }
});
test('scope changes discard observations, journal and local counts of another competition or account', () => {
  const foreign = {...scope, ownerId:'other-user'};
  const r = report({snapshot:snapshot(foreign), local:local(foreign), journal:journal({scope:foreign,status:'pending',tatamiNumber:55})});
  assert.equal(r.reading,'checking');
  assert.equal(r.verdict,'checking');
  assert.equal(r.journal,'checking');
  assert.equal(r.queueCounts,null);
  assert.deepEqual(r.rows,[]);
  assert.ok(!JSON.stringify(r).includes('55'));
});
test('unreadable or stale local queues are never displayed as empty', () => {
  for (const l of [local({status:'unavailable'}),local({checkedAt:now-15001}),local({checkedAt:now+1})]) {
    const r=report({local:l});
    assert.equal(r.queueCounts,null);
    assert.notEqual(r.verdict,'ready');
  }
  const r=report({local:local({status:'open',counts:{...counts,conflict:2}})});
  assert.equal(r.queueCounts.conflict,2);
  assert.ok(has(r,'local-open'));
});
test('local verdict awaits a later read after a queue change even when sources are fresh', () => {
  const r=report({local:local({clearSince:now})});
  assert.equal(r.reading,'fresh');
  assert.equal(r.verdict,'awaiting-server');
  assert.ok(has(r,'local-awaiting-server'));
});
test('only a running active session with old or invalid update gets a clock signal', () => {
  for (const updated_at of [iso(now-120001),'invalid',iso(now+1)]) {
    const r=report({snapshot:snapshot({sessions:ok([row({updated_at})])})});
    assert.ok(has(r,'clock-1'));
  }
  for (const fields of [{is_running:false},{tatami_status:'break'},{tatami_status:'closed'}]) {
    const r=report({snapshot:snapshot({sessions:ok([row({updated_at:iso(now-500000),...fields})])})});
    assert.equal(r.rows[0].observation,'old');
    assert.ok(!has(r,'clock-1'));
  }
});
test('multiple sessions are flagged without selecting an arbitrary session', () => {
  const r=report({snapshot:snapshot({sessions:ok([row(),row({id:'s2'})])})});
  assert.equal(r.rows.length,1);
  assert.equal(r.rows[0].observation,'unknown');
  assert.ok(has(r,'multiple-1'));
});
test('match divergence is a warning only for comparable active references', () => {
  const divergent=slot({match_id:'different'});
  const r=report({snapshot:snapshot({slots:ok([divergent])})});
  assert.equal(r.signals.find(s=>s.id==='match-1').severity,'warning');
  for (const slots of [[divergent,slot({id:'q2'})],[slot({match_id:null})],[slot({slot_status:'scheduled',match_id:'different'})]]) {
    assert.ok(!has(report({snapshot:snapshot({slots:ok(slots)})}),'match-1'));
  }
  assert.ok(!has(report({snapshot:snapshot({sessions:ok([row({current_match_id:null})]),slots:ok([divergent])})}),'match-1'));
  assert.ok(!has(report({snapshot:snapshot({sessions:ok([row({current_match_id:divergent.id})]),slots:ok([divergent])})}),'match-1'));
});
test('journal inspection reads only the account key; foreign competition pending hides details', () => {
  const map=new Map();
  const storage={getItem:key=>map.get(key)??null,setItem:(key,value)=>map.set(key,value)};
  const payload={competition_id:scope.competitionId,tatami_number:1,match_id:match,round_number:1,expected_session_version:iso(now),pss_source:'manual',is_active:true,red_score:2,blue_score:0,red_gam_jeom:0,blue_gam_jeom:0,time_remaining_secs:30};
  beginManualPssAttempt(storage,scope.ownerId,attempt,payload);
  assert.equal(inspectSupervisionJournal(storage,scope,now).status,'pending');
  assert.equal(inspectSupervisionJournal(storage,scope,now).tatamiNumber,1);
  assert.equal(inspectSupervisionJournal(storage,{...scope,ownerId:'other'},now).status,'clear');
  const foreign=inspectSupervisionJournal(storage,{...scope,competitionId:other},now);
  assert.equal(foreign.status,'other-pending');
  assert.equal(foreign.tatamiNumber,undefined);
  assert.ok(!JSON.stringify(foreign).includes(match));
  assert.ok(has(report({journal:inspectSupervisionJournal(storage,scope,now)}),'journal-pending'));
  finishManualPssAttempt(storage,scope.ownerId,attempt,'reviewed');
  assert.equal(inspectSupervisionJournal(storage,scope,now).status,'clear');
  storage.setItem(manualPssJournalKey(scope.ownerId),'broken');
  assert.equal(inspectSupervisionJournal(storage,scope,now).status,'unavailable');
  assert.equal(storage.getItem(manualPssJournalKey(scope.ownerId)),'broken');
});
test('unavailable journal, stale journal and inaccessible storage raise a caution', () => {
  const unreadable=inspectSupervisionJournal({getItem(){throw Error('denied')}},scope,now);
  assert.equal(unreadable.status,'unavailable');
  for (const j of [unreadable,journal({checkedAt:now-15001}),null]) assert.ok(has(report({journal:j}),'journal-unavailable'));
  const r=report({journal:journal({status:'other-pending'})});
  assert.ok(has(r,'journal-pending'));
  assert.ok(!JSON.stringify(r).includes('Tatami undefined'));
});
test('history deduplicates unchanged observations, preserves operator declarations and has a 30 entry bound', () => {
  const observed={kind:'observation',at:now,label:'Checking'};
  const entries=appendSupervisionHistory([],observed);
  assert.equal(appendSupervisionHistory(entries,{...observed,at:now+1}),entries);
  const note={kind:'operator',at:now+2,label:'Prise en charge'};
  let log=appendSupervisionHistory(entries,note);
  assert.equal(log.length,2);
  assert.equal(appendSupervisionHistory(log,{...observed,at:now+3}),log);
  for(let i=0;i<40;i++) log=appendSupervisionHistory(log,{...note,at:now+i});
  assert.equal(log.length,30);
  assert.equal(log[0].at,now+39);
});
