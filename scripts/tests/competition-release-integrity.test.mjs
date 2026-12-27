import test, { beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  inspectCompetitionLocalQueues, offlineQueueKey, OFFLINE_QUEUE_KINDS,
} from '../../artifacts/tkd365pro/src/lib/offlineQueueIntegrity.ts';
import {
  advanceLocalIntegrity, competitionIntegrityVerdict, gatePrecompetitionDecision, integrityMessage,
} from '../../artifacts/tkd365pro/src/lib/competitionReleaseIntegrity.ts';
import { precompetitionDecision, PRECOMPETITION_CHECK_IDS } from '../../artifacts/tkd365pro/src/lib/precompetitionAnomalies.ts';
import { commandProgress } from '../../artifacts/tkd365pro/src/lib/competitionCommandCenter.ts';
import { buildCompetitionAssistant } from '../../artifacts/tkd365pro/src/lib/competitionAssistant.ts';

const scope = { ownerId: 'agent-a', competitionId: 'comp-a' };
const other = { ownerId: 'agent-b', competitionId: 'comp-a' };
let values, writes;
beforeEach(() => {
  values = new Map(); writes = 0;
  globalThis.window = { localStorage: {
    getItem: key => values.get(key) ?? null,
    setItem: () => { writes++; throw Error('unexpected write'); },
    removeItem: () => { writes++; throw Error('unexpected removal'); },
  } };
});
afterEach(() => { assert.equal(writes, 0); delete globalThis.window; });
const at = '2026-12-27T09:00:00Z';
const state = (kind, item) => {
  const base = { id: 'row-1', userId: scope.ownerId, competitionId: scope.competitionId };
  const payloads = {
    scoreActions: { kind: 'kyorugi', pairingId: 'pairing-1', attempts: 0, payload: {}, status: 'pending', createdAt: at },
    slotScoreActions: { slotId: 'slot-1', slot: {}, payload: {}, status: 'pending', createdAt: at },
    tatamiActions: { sessionId: 'session-1', base: {}, changes: {}, state: 'pending', savedAt: at },
    attendanceActions: { participantId: 'participant-1', source: 'kyorugi_registrations', discipline: 'kyorugi', status: 'checked_in', baseExists: true, state: 'pending', createdAt: at },
    checkinActions: { entryId: 'entry-1', type: 'weighin', attempts: 0, payload: {}, base: {}, status: 'pending', timestamp: at },
  };
  return { ...base, ...payloads[kind], ...item };
};
function put(kind, rows, userId = scope.ownerId) { values.set(offlineQueueKey(kind, userId), JSON.stringify(rows)); }
const inspect = () => inspectCompetitionLocalQueues(scope.ownerId, scope.competitionId);
const checkpoint = (previous, time, online = true, invalidate = false) => advanceLocalIntegrity(previous, inspect(), time, online, invalidate);
test('all five readable empty queues permit only a new server read', () => {
  const local = checkpoint(null, 1000);
  assert.equal(local.status,'clear');
  assert.equal(competitionIntegrityVerdict(scope,local,999),'awaiting-server');
  assert.equal(competitionIntegrityVerdict(scope,local,1000),'ready');
});
test('all five open queue types prevent GO and projection readiness', () => {
  for (const kind of OFFLINE_QUEUE_KINDS) put(kind,[state(kind)]);
  const local = checkpoint(null, 1000);
  assert.equal(local.counts.pending,5);
  assert.equal(competitionIntegrityVerdict(scope,local,2000),'open');
  assert.equal(gatePrecompetitionDecision('go','open'),'no-go');
});
test('queues for another competition or account do not count as local open actions', () => {
  put('scoreActions',[state('scoreActions',{competitionId:'comp-b'})]);
  put('checkinActions',[state('checkinActions',{userId:'agent-b'})],'agent-b');
  assert.equal(inspect().status,'clear');
});
test('syncing, failed and conflict remain unresolved; synced and archived are excluded', () => {
  put('scoreActions',['syncing','failed','conflict','synced','archived'].map((status,i)=>state('scoreActions',{id:'s'+i,status})));
  assert.deepEqual(inspect().counts,{pending:0,syncing:1,failed:1,conflict:1});
  assert.equal(inspect().status,'open');
});
test('malformed queue cannot be discarded or treated as zero, even if another queue is readable', () => {
  const key=offlineQueueKey('scoreActions',scope.ownerId); values.set(key,'invalid-json');
  put('checkinActions',[state('checkinActions')]);
  const local=checkpoint(null,1000);
  assert.equal(local.status,'unavailable'); assert.deepEqual(local.unreadableKinds,['scoreActions']);
  assert.equal(local.counts.pending,1); assert.equal(values.get(key),'invalid-json');
  assert.equal(competitionIntegrityVerdict(scope,local,2000),'unavailable');
});
test('account mismatch in raw storage fails closed and never leaks records', () => {
  put('scoreActions',[state('scoreActions',{userId:'agent-b'})]);
  assert.equal(inspect().status,'unavailable');
  assert.equal(inspect().counts.pending,0);
  assert.doesNotMatch(JSON.stringify(inspect()),/agent-b|pairing-1/);
});
test('storage access errors suppress readiness', () => {
  window.localStorage.getItem = () => { throw Error('blocked'); };
  const local=checkpoint(null,1000);
  assert.equal(local.unreadableKinds.length,5);
  assert.equal(competitionIntegrityVerdict(scope,local,2000),'unavailable');
});
test('recovery from open queue requires a new read started after clearance, not a late response', () => {
  let local=checkpoint(null,1000);
  put('scoreActions',[state('scoreActions')]); local=checkpoint(local,1500);
  assert.equal(competitionIntegrityVerdict(scope,local,1200),'open');
  put('scoreActions',[state('scoreActions',{status:'synced'})]); local=checkpoint(local,2000);
  assert.equal(competitionIntegrityVerdict(scope,local,1200),'awaiting-server');
  assert.equal(competitionIntegrityVerdict(scope,local,2100),'ready');
});
test('recovery from unreadable file and connection loss also demands fresh read', () => {
  const key=offlineQueueKey('tatamiActions',scope.ownerId);
  values.set(key,'bad'); let local=checkpoint(null,1000);
  values.delete(key); local=checkpoint(local,2000);
  assert.equal(competitionIntegrityVerdict(scope,local,1500),'awaiting-server');
  local=checkpoint(local,2500,false);
  assert.equal(competitionIntegrityVerdict(scope,local,2300),'offline');
  local=checkpoint(local,3000,true);
  assert.equal(competitionIntegrityVerdict(scope,local,2300),'awaiting-server');
  assert.equal(competitionIntegrityVerdict(scope,local,3100),'ready');
});
test('routine inspection preserves clear checkpoint, external storage event invalidates it', () => {
  let local=checkpoint(null,1000); local=checkpoint(local,2000);
  assert.equal(local.clearSince,1000);
  local=checkpoint(local,3000,true,true);
  assert.equal(local.clearSince,3000);
  assert.equal(competitionIntegrityVerdict(scope,local,2500),'awaiting-server');
});
test('account or competition switch hides previous state', () => {
  const local=checkpoint(null,1000);
  assert.equal(competitionIntegrityVerdict(other,local,2000),'checking');
  assert.equal(competitionIntegrityVerdict({...scope,competitionId:'comp-b'},local,2000),'checking');
  assert.equal(competitionIntegrityVerdict(null,local,2000),'checking');
});
test('GO remains suspended until local queue readiness; NO-GO server is never overridden', () => {
  const checks=PRECOMPETITION_CHECK_IDS.map(id=>({id,status:'ok',source:'verified',detail:''}));
  const server=precompetitionDecision(checks);
  assert.equal(server,'go');
  for (const verdict of ['offline','open','unavailable','checking','awaiting-server']) {
    assert.equal(gatePrecompetitionDecision(server,verdict),'no-go');
  }
  assert.equal(gatePrecompetitionDecision(server,'ready'),'go');
  assert.equal(gatePrecompetitionDecision('no-go','ready'),'no-go');
  assert.equal(gatePrecompetitionDecision(null,'ready'),null);
});
test('integrated synthetic lifecycle: validated checklist, queued score, sync, fresh server snapshot', () => {
  const start = Date.parse(at);
  let local=checkpoint(null,start-1000);
  const checks=PRECOMPETITION_CHECK_IDS.map(id=>({id,status:'ok',source:'verified',detail:''}));
  assert.equal(gatePrecompetitionDecision(precompetitionDecision(checks),competitionIntegrityVerdict(scope,local,start)),'go');
  const base={id:'slot-1',competition_id:'comp-a',tatami_number:1,category_name:'Seniors',match_id:'m1',
    red_athlete:'A',blue_athlete:'B',round_name:'finale',scheduled_time:at,duration_minutes:5,called_at:null};
  const snap = row => ({...scope,readStartedAt:start,observedAt:at,slots:{ok:true,data:[row]},
    sessions:{ok:true,data:[{id:'s1',competition_id:'comp-a',tatami_number:1,tatami_status:'idle',current_match_id:null,is_running:false}]},
    categories:{ok:true,data:[]},medicalOpen:{ok:true,data:0},protestsOpen:{ok:true,data:0}});
  assert.equal(buildCompetitionAssistant(snap({...base,slot_status:'scheduled'}),2).forecasts.length,1);
  put('slotScoreActions',[state('slotScoreActions')]); local=checkpoint(local,start+1000);
  assert.equal(competitionIntegrityVerdict(scope,local,start),'open');
  put('slotScoreActions',[state('slotScoreActions',{status:'synced'})]); local=checkpoint(local,start+2000);
  assert.equal(competitionIntegrityVerdict(scope,local,start),'awaiting-server');
  const fresh={...snap({...base,slot_status:'completed'}),readStartedAt:start+3000};
  assert.equal(competitionIntegrityVerdict(scope,local,fresh.readStartedAt),'ready');
  assert.equal(commandProgress(fresh.slots.data,[]).completionPercent,100);
  assert.equal(buildCompetitionAssistant(fresh,2).status,'no_remaining');
});
test('device information does not expose record identity or other devices', () => {
  put('scoreActions',[state('scoreActions',{status:'failed'})]);
  const local=checkpoint(null,1000);
  assert.match(integrityMessage('open',local),/1 action/);
  assert.doesNotMatch(integrityMessage('open',local),/pairing-1|row-1/);
});
test('projection covers a 5000-créneau synthetic workload without source mutation', () => {
  const rows=Array.from({length:5000},(_,i)=>({id:'slot-'+i,competition_id:'comp-a',tatami_number:i%10+1,
    category_name:'Seniors',match_id:'m'+i,red_athlete:'A',blue_athlete:'B',round_name:'Tour',
    scheduled_time:at,duration_minutes:5,slot_status:'scheduled',called_at:null}));
  const sessions=Array.from({length:10},(_,i)=>({id:'s'+i,competition_id:'comp-a',tatami_number:i+1,tatami_status:'idle',current_match_id:null,is_running:false}));
  const snap={...scope,observedAt:at,slots:{ok:true,data:rows},sessions:{ok:true,data:sessions},
    categories:{ok:true,data:[]},medicalOpen:{ok:false,reason:'unavailable'},protestsOpen:{ok:false,reason:'unavailable'}};
  const result=buildCompetitionAssistant(snap,2);
  assert.equal(result.forecasts.length,5000); assert.equal(result.tatamis.length,10); assert.equal(result.status,'forecast');
  assert.equal(rows[0].slot_status,'scheduled'); assert.equal(rows[4999].id,'slot-4999');
});
