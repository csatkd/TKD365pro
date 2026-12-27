import test from 'node:test';
import assert from 'node:assert/strict';
import { queueTatamiOfflineUpdate, readTatamiOfflineQueue, planTatamiOfflineReplay, isCurrentTatamiReplay, updateTatamiOfflineAction, removeTatamiOfflineAction } from '../../artifacts/tkd365pro/src/lib/tatamiOfflineQueue.ts';
import { offlineQueueKey, inspectCompetitionLocalQueues, OFFLINE_QUEUE_CHANGED_EVENT } from '../../artifacts/tkd365pro/src/lib/offlineQueueIntegrity.ts';
import { enqueueScore, updateQueuedScore } from '../../artifacts/tkd365pro/src/lib/offlineScoreQueue.ts';
import { enqueueSlotScore, updateQueuedSlotScore } from '../../artifacts/tkd365pro/src/lib/offlineSlotScoreQueue.ts';
import { appendCompetitionDayAttendanceActions, updateCompetitionDayAttendanceAction } from '../../artifacts/tkd365pro/src/lib/competitionDayOfflineAttendance.ts';
import { appendUnifiedCheckinOfflineActions, updateUnifiedCheckinOfflineAction } from '../../artifacts/tkd365pro/src/lib/unifiedCheckinOfflineQueue.ts';
import { advanceLocalIntegrity, competitionIntegrityVerdict, gatePrecompetitionDecision } from '../../artifacts/tkd365pro/src/lib/competitionReleaseIntegrity.ts';
import { PRECOMPETITION_CHECK_IDS, precompetitionDecision } from '../../artifacts/tkd365pro/src/lib/precompetitionAnomalies.ts';
import { mapCompetitionDayParticipants } from '../../artifacts/tkd365pro/src/lib/competitionDayExecution.ts';
import { commandProgress, commandSchedule, readCommandRows, validCommandSlot } from '../../artifacts/tkd365pro/src/lib/competitionCommandCenter.ts';
import { buildCompetitionAssistant } from '../../artifacts/tkd365pro/src/lib/competitionAssistant.ts';

const at = '2027-01-15T09:00:00Z';
const t = Date.parse(at);
const user = 'fixture-arbitre';
const competition = 'fixture-national';
const scope = {ownerId:user,competitionId:competition};
const server = (patch={}) => ({
  id:'tatami-1',competition_id:competition,current_match_id:'match-1',round_number:1,tatami_status:'active',
  red_score:0,blue_score:0,red_gam_jeom:0,blue_gam_jeom:0,time_remaining_secs:120,is_running:false,...patch,
});
const ok = data => ({ok:true,data});
function storage() {
  const data = new Map();
  const events = [];
  let fail = false;
  return { data, events, setFail(v){fail=v;}, window:{
    localStorage:{getItem:k=>data.get(k)??null,setItem(k,v){if(fail)throw Error('quota');data.set(k,String(v));},removeItem:k=>data.delete(k)},
    dispatchEvent(event){events.push(event);return true;},
  }};
}
function withStorage(fn) {
  const original=globalThis.window;
  const s=storage();globalThis.window=s.window;
  try{return fn(s);}finally{if(original===undefined)delete globalThis.window;else globalThis.window=original;}
}
const action=()=>readTatamiOfflineQueue(user).actions[0];

test('offline scoreboard preserves each first baseline across multi-field changes',()=>withStorage(()=>{
  assert.equal(queueTatamiOfflineUpdate(user,server(),{red_score:2}).ok,true);
  assert.equal(queueTatamiOfflineUpdate(user,server({red_score:2}),{red_score:4,blue_score:3,red_gam_jeom:1}).ok,true);
  const a=action();
  assert.deepEqual(a.base,{red_score:0,blue_score:0,red_gam_jeom:0});
  assert.deepEqual(a.changes,{red_score:4,blue_score:3,red_gam_jeom:1});
  assert.deepEqual(planTatamiOfflineReplay(server(),a),{decision:'safe_to_apply',matchContext:{matchId:'match-1',roundNumber:1},fields:['red_score','blue_score','red_gam_jeom']});
  assert.equal(planTatamiOfflineReplay(server(a.changes),a).decision,'already_applied');
  assert.equal(planTatamiOfflineReplay(server({blue_score:1}),a).decision,'conflict');
}));
test('same scores on reassigned tatami or next round never count as applied or safe',()=>withStorage(s=>{
  queueTatamiOfflineUpdate(user,server(),{red_score:4});const a=action();
  for(const patch of [{current_match_id:'match-2'},{round_number:2},{id:'tatami-2'},{competition_id:'other'}]){
    for(const values of [{red_score:0},{red_score:4}])assert.equal(planTatamiOfflineReplay(server({...patch,...values}),a).decision,'conflict');
  }
  const raw=s.data.get(offlineQueueKey('tatamiActions',user));
  assert.equal(queueTatamiOfflineUpdate(user,server({round_number:2}),{red_score:3}).ok,false);
  assert.equal(s.data.get(offlineQueueKey('tatamiActions',user)),raw);
}));
test('historical action with no match context stays review-only; missing identity new action is retained as conflict',()=>withStorage(s=>{
  queueTatamiOfflineUpdate(user,server(),{red_score:2});
  const old=action();delete old.matchContext;
  const key=offlineQueueKey('tatamiActions',user);s.data.set(key,JSON.stringify([old]));
  const raw=s.data.get(key);
  assert.equal(planTatamiOfflineReplay(server({red_score:2}),action()).decision,'conflict');
  assert.equal(queueTatamiOfflineUpdate(user,server(),{red_score:3}).ok,false);
  assert.equal(s.data.get(key),raw);
  const result=queueTatamiOfflineUpdate('other-user',server({current_match_id:null}),{blue_score:1});
  assert.equal(result.ok,true);assert.match(result.warning,/sans synchronisation/);
  assert.equal(readTatamiOfflineQueue('other-user').actions[0].state,'conflict');
}));
test('corrupt payload or missing baseline cannot produce a replay, even if values look applied',()=>withStorage(()=>{
  queueTatamiOfflineUpdate(user,server(),{red_score:2});
  const a=action();
  for(const bad of [{...a,base:{}},{...a,changes:{current_match_id:'wrong'}},{...a,changes:{red_score:-1}},{...a,matchContext:{roundNumber:1}}]){
    assert.equal(planTatamiOfflineReplay(server({red_score:2}),bad).decision,'conflict');
  }
  assert.equal(queueTatamiOfflineUpdate(user,server(),{red_score:NaN}).ok,false);
}));
test('stale action cannot be replayed after removal, change or conflict in another document',()=>withStorage(()=>{
  queueTatamiOfflineUpdate(user,server(),{red_score:2});const initial=action();
  assert.equal(isCurrentTatamiReplay(user,initial),true);
  queueTatamiOfflineUpdate(user,server({red_score:2}),{red_score:3});
  assert.equal(isCurrentTatamiReplay(user,initial),false);
  const newer=action();assert.equal(updateTatamiOfflineAction(user,newer.id,{state:'conflict'}),true);
  assert.equal(isCurrentTatamiReplay(user,newer),false);
  removeTatamiOfflineAction(user,newer.id);assert.equal(isCurrentTatamiReplay(user,newer),false);
  assert.equal(updateTatamiOfflineAction(user,newer.id,{state:'syncing'}),false);
}));
test('two simulated arbitres on the same tatami: conditional replay protects conflicting score and match/round',()=>{
  const a=withStorage(()=>{queueTatamiOfflineUpdate(user,server(),{red_score:3});return action();});
  const b=withStorage(()=>{queueTatamiOfflineUpdate(user,server(),{red_score:5});return action();});
  let remote=server();
  const apply = queued => {
    const plan=planTatamiOfflineReplay(remote,queued);
    if(plan.decision==='safe_to_apply') remote={...remote,...queued.changes};
    return plan.decision;
  };
  assert.equal(apply(a),'safe_to_apply');
  assert.equal(apply(a),'already_applied');
  assert.equal(apply(b),'conflict');
  assert.equal(remote.red_score,3);
  remote=server({current_match_id:'next'});
  assert.equal(apply(a),'conflict');assert.equal(remote.red_score,0);
});
test('all five queue writers notify the current account only after successful persistence; failure preserves the queue',()=>withStorage(s=>{
  const common={userId:user,competitionId:competition};
  enqueueScore({...common,id:'score',kind:'kyorugi',pairingId:'pair',payload:{red:2},pairing:{}});
  enqueueSlotScore({...common,id:'slot',slotId:'slot-1',slot:{},payload:{},createdAt:at});
  queueTatamiOfflineUpdate(user,server(),{red_score:2});
  appendCompetitionDayAttendanceActions(user,[{...common,id:'attendance',participantId:'p1',source:'athlete_competition_entries',discipline:'kyorugi',status:'checked_in',baseExists:false,baseStatus:null,baseMarkedAt:null,createdAt:at,state:'pending'}]);
  appendUnifiedCheckinOfflineActions(user,[{...common,id:'checkin',type:'weighin',entryId:'p1',athleteName:'Fictif',athleteLicense:'FICT',payload:{measured_weight:55},timestamp:at,status:'pending',attempts:0,base:{}}]);
  assert.deepEqual(s.events.map(e=>e.detail.kind),['scoreActions','slotScoreActions','tatamiActions','attendanceActions','checkinActions']);
  assert.ok(s.events.every(e=>e.type===OFFLINE_QUEUE_CHANGED_EVENT&&e.detail.ownerId===user&&Object.keys(e.detail).length===2));
  assert.equal(inspectCompetitionLocalQueues(user,competition).counts.pending,5);
  const previous=s.data.get(offlineQueueKey('tatamiActions',user));s.setFail(true);
  assert.equal(queueTatamiOfflineUpdate(user,server({red_score:2}),{red_score:3}).ok,false);
  assert.equal(s.events.length,5);assert.equal(s.data.get(offlineQueueKey('tatamiActions',user)),previous);
  s.setFail(false);
  let local=advanceLocalIntegrity(null,inspectCompetitionLocalQueues(user,competition),t,false);
  assert.equal(competitionIntegrityVerdict(scope,local,t),'offline');
  updateQueuedScore(user,'score',{status:'synced'});updateQueuedSlotScore(user,'slot-1',{status:'synced'});
  removeTatamiOfflineAction(user,action().id);
  updateCompetitionDayAttendanceAction(user,'attendance',{state:'synced'});
  updateUnifiedCheckinOfflineAction(user,'checkin',{status:'synced'});
  local=advanceLocalIntegrity(local,inspectCompetitionLocalQueues(user,competition),t+1000,true,true);
  assert.equal(competitionIntegrityVerdict(scope,local,t),'awaiting-server');
  assert.equal(competitionIntegrityVerdict(scope,local,t+2000),'ready');
}));
const categories = ['Combat','Poomsae','Casse'].map((comp_type,i)=>({id:'cat-'+i,competition_id:competition,name:comp_type,comp_type}));
const makeRows = n=>Array.from({length:n},(_,i)=>({
  id:'slot-'+String(i).padStart(5,'0'),competition_id:competition,tatami_number:i%8+1,category_name:categories[i%3].name,
  match_id:'match-'+i,red_athlete:'Fictif A '+i,blue_athlete:'Fictif B '+i,round_name:'Tour',scheduled_time:new Date(t+Math.floor(i/8)*5*60000).toISOString(),
  duration_minutes:5,slot_status:'scheduled',called_at:null,
}));
const sessions=Array.from({length:8},(_,i)=>({id:'session-'+i,competition_id:competition,tatami_number:i+1,tatami_status:'idle',is_running:false,current_match_id:null}));
const snapshot=(slots)=>({...scope,observedAt:at,readStartedAt:t,slots:ok(slots),sessions:ok(sessions),categories:ok(categories),medicalOpen:ok(0),protestsOpen:ok(0)});
test('national scenario: 600 synthetic registrations, duplicate source, attendance, 300 slots across 8 tatamis and 3 disciplines',()=>{
  const entries=Array.from({length:600},(_,i)=>({id:'entry-'+i,athlete_id:'athlete-'+i,athlete_name:'Athlete fictif '+i,club_name:'Club fictif '+i%24,category_id:categories[i%3].id,entry_status:'approved'}));
  const duplicate={...entries[0],id:'duplicate',weight_category:'Combat'};
  const attendanceRecords=entries.slice(0,590).map(e=>({entry_id:e.id,discipline:['kyorugi','poomsae','casse'][Number(e.category_id.slice(-1))],attendance_status:'checked_in',marked_at:at}));
  const participants=mapCompetitionDayParticipants({entries,kyorugiRegistrations:[duplicate],categories,attendanceRecords});
  assert.equal(participants.length,600);assert.equal(participants.filter(p=>p.checkin_status==='checked_in').length,590);
  assert.equal(new Set(participants.map(p=>p.club)).size,24);
  const rows=makeRows(300);
  assert.equal(commandSchedule(rows,sessions,at,10).queues.length,8);
  assert.equal(buildCompetitionAssistant(snapshot(rows),0).forecasts.length,300);
  const final=rows.map((row,i)=>({...row,slot_status:i<5?'cancelled':'completed'}));
  assert.deepEqual(commandProgress(final,categories).total,{total:295,completed:295,inProgress:0,pending:0,cancelled:5});
  assert.equal(commandProgress(final,categories).completionPercent,100);
  assert.equal(buildCompetitionAssistant(snapshot(final),0).status,'no_remaining');
});
test('six concurrent independent paginated reads of 3,000 synthetic slots preserve complete, scoped totals',async()=>{
  const rows=makeRows(3000);
  const readers=Array.from({length:6},()=>readCommandRows(async(from,to)=>({data:rows.slice(from,to+1),count:rows.length,error:null}),row=>validCommandSlot(row,competition),250));
  const results=await Promise.all(readers);
  assert.ok(results.every(r=>r.ok&&r.data.length===3000&&r.data[2999].id===rows[2999].id));
  const broken=await readCommandRows(async(from,to)=>({data:rows.slice(from,to+1),count:rows.length+(from?1:0),error:null}),row=>validCommandSlot(row,competition),250);
  assert.equal(broken.ok,false);
  assert.equal(buildCompetitionAssistant(snapshot(rows),2).forecasts.length,3000);
});
test('national checklist GO remains blocked with unresolved action on this device and until fresh read',()=>withStorage(()=>{
  const checks=PRECOMPETITION_CHECK_IDS.map(id=>({id,status:'ok',source:'verified',detail:''}));
  const decision=precompetitionDecision(checks);
  queueTatamiOfflineUpdate(user,server(),{red_score:2});
  let local=advanceLocalIntegrity(null,inspectCompetitionLocalQueues(user,competition),t,true);
  assert.equal(gatePrecompetitionDecision(decision,competitionIntegrityVerdict(scope,local,t)),'no-go');
  removeTatamiOfflineAction(user,action().id);
  local=advanceLocalIntegrity(local,inspectCompetitionLocalQueues(user,competition),t+100,true,true);
  assert.equal(gatePrecompetitionDecision(decision,competitionIntegrityVerdict(scope,local,t)),'no-go');
  assert.equal(gatePrecompetitionDecision(decision,competitionIntegrityVerdict(scope,local,t+200)),'go');
}));
