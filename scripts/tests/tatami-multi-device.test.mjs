import assert from 'node:assert/strict';
import { test } from 'node:test';
import { queueTatamiOfflineUpdate,readTatamiOfflineQueue,planTatamiOfflineReplay,resolveTatamiReplayAfterConditionalMiss,removeTatamiOfflineAction,updateTatamiOfflineAction } from '../../artifacts/tkd365pro/src/lib/tatamiOfflineQueue.ts';

const original=globalThis.window;
function device(owner){
  const storage=new Map();
  return {owner,storage,select(){globalThis.window={localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,String(v))}};}};
}
const baseline={id:'session-1',competition_id:'event-1',current_match_id:'match-1',round_number:1,tatami_status:'active',red_score:0,blue_score:0,red_gam_jeom:0,blue_gam_jeom:0,time_remaining_secs:90,is_running:true};
function queue(device,changes){
  device.select();
  assert.equal(queueTatamiOfflineUpdate(device.owner,baseline,changes).ok,true);
  return readTatamiOfflineQueue(device.owner).actions[0];
}
// Local model of the existing PostgREST conditional update; never writes a database.
function conditional(server,action,plan){
  assert.equal(plan.decision,'safe_to_apply');
  const matched=server.id===action.sessionId&&server.competition_id===action.competitionId&&server.current_match_id===plan.matchContext.matchId&&server.round_number===plan.matchContext.roundNumber&&plan.fields.every(f=>Object.is(server[f],action.base[f]));
  if(matched)Object.assign(server,action.changes);
  return matched;
}
function setup(t,a={red_score:4},b={red_score:4}){
  t.after(()=>{if(original===undefined)delete globalThis.window;else globalThis.window=original;});
  const one=device('referee-a'),two=device('referee-b'),server={...baseline};
  const first=queue(one,a),second=queue(two,b);
  return {one,two,server,first,second};
}

test('two independently persisted devices replaying identical scores clear only the confirmed duplicate',t=>{
  const {one,two,server,first,second}=setup(t);
  const firstPlan=planTatamiOfflineReplay(server,first),secondPlan=planTatamiOfflineReplay(server,second);
  assert.equal(conditional(server,first,firstPlan),true);
  assert.equal(conditional(server,second,secondPlan),false);
  assert.equal(resolveTatamiReplayAfterConditionalMiss(server,true,second),'already_applied');
  two.select();assert.equal(removeTatamiOfflineAction(two.owner,second.id),true);
  assert.equal(readTatamiOfflineQueue(two.owner).actions.length,0);
  one.select();assert.equal(readTatamiOfflineQueue(one.owner).actions.length,1);
  assert.equal(server.red_score,4);
});
test('divergent scores retain the losing queue and do not overwrite the winner',t=>{
  const {two,server,first,second}=setup(t,{red_score:4},{red_score:7});
  const onePlan=planTatamiOfflineReplay(server,first),twoPlan=planTatamiOfflineReplay(server,second);
  assert.equal(conditional(server,first,onePlan),true);
  assert.equal(conditional(server,second,twoPlan),false);
  assert.equal(resolveTatamiReplayAfterConditionalMiss(server,true,second),'conflict');
  two.select();assert.equal(updateTatamiOfflineAction(two.owner,second.id,{state:'conflict',serverSnapshot:{red_score:4}}),true);
  const pending=readTatamiOfflineQueue(two.owner).actions[0];
  assert.equal(pending.state,'conflict');assert.equal(pending.changes.red_score,7);
  assert.equal(server.red_score,4);
});
test('same visible score in a different match, round, session or competition is never confirmation',t=>{
  const {second,server}=setup(t);
  const applied={...server,...second.changes};
  for(const change of [{current_match_id:'match-2'},{round_number:2},{id:'session-2'},{competition_id:'event-2'}]){
    assert.equal(resolveTatamiReplayAfterConditionalMiss({...applied,...change},true,second),'conflict');
  }
});
test('failed, absent or incomplete reread cannot confirm a duplicate, nor can unchanged baseline',t=>{
  const {second,server}=setup(t,{red_score:4},{red_score:4,blue_score:3});
  assert.equal(resolveTatamiReplayAfterConditionalMiss({...server,...second.changes},false,second),'conflict');
  assert.equal(resolveTatamiReplayAfterConditionalMiss(null,true,second),'conflict');
  assert.equal(resolveTatamiReplayAfterConditionalMiss({...server,red_score:4},true,second),'conflict');
  assert.equal(resolveTatamiReplayAfterConditionalMiss(server,true,second),'conflict');
});
test('second device after reboot still retains its own action and original baseline',t=>{
  const {one,two,first,second}=setup(t);
  one.select();assert.deepEqual(readTatamiOfflineQueue(one.owner).actions,[first]);
  assert.deepEqual(readTatamiOfflineQueue(two.owner).actions,[]);
  two.select();assert.deepEqual(readTatamiOfflineQueue(two.owner).actions,[second]);
  assert.deepEqual(readTatamiOfflineQueue(one.owner).actions,[]);
});
