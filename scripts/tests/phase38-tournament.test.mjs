import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {readCatalog} from '../schema/source-catalog.mjs';
import {buildPhase38,phase38Manifest} from '../schema/phase38-structure.mjs';
import {syncAttendanceViaRpc,attendanceCanResume,OfflineAttendanceConflictError} from '../../artifacts/tkd365pro/src/lib/attendanceSync.ts';
import {appendCompetitionDayAttendanceActions,readCompetitionDayAttendanceQueue,updateCompetitionDayAttendanceAction} from '../../artifacts/tkd365pro/src/lib/competitionDayOfflineAttendance.ts';
import {syntheticLayout} from '../release/staging-layout-fixtures.mjs';
import {evaluateStagingLayout} from '../release/staging-isolation.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url)), rev=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
const at='2026-12-28T12:00:00.123456Z';
const action={id:'a5000000-0000-0000-0000-000000000001',userId:'actor-a',competitionId:'c1',participantId:'p1',source:'athlete_competition_entries',discipline:'poomsae',status:'checked_in',baseExists:false,baseStatus:null,baseMarkedAt:null,createdAt:at,state:'pending'};
test('reviewed 24 tables, 12 enums and 22 columns; historical policies and opaque blocks never executed',async()=>{
 const catalog=await readCatalog(root,rev),manifest=await phase38Manifest(),result=await buildPhase38(catalog,manifest);
 assert.equal(result.addedTables.length,24);assert.equal(result.enumCount,12);assert.equal(result.columns,22);
 assert.doesNotMatch(result.sql,/\bCREATE POLICY\b|\bDO\s+\$|\bDROP TYPE\b|\bGRANT\s+/i);
 const tampered=structuredClone(manifest);tampered.columns[0].sql+=' DROP TABLE public.athletes;';
 await assert.rejects(buildPhase38(catalog,tampered));
 const altered=structuredClone(manifest);altered.entries[0].sha256='0'.repeat(64);await assert.rejects(buildPhase38(catalog,altered));
});
test('lost acknowledgement resumes original actor/action/base with server-issued timestamp, no legacy fallback',async()=>{
 const sent=[];let calls=0;
 const client={rpc:async(name,args)=>{sent.push({name,args});calls++;if(calls===1)throw Error('network interruption');return {data:{status:'applied',marked_at:at,attendance_status:'checked_in'},error:null}}};
 await assert.rejects(syncAttendanceViaRpc(client,action));
 assert.equal(await syncAttendanceViaRpc(client,{...action,state:'syncing'}),at);
 assert.deepEqual(sent[0],sent[1]);assert.equal(sent[0].name,'phase38_sync_attendance');assert.equal(sent[0].args.p_actor,'actor-a');
 assert.equal(attendanceCanResume({...action,state:'syncing'}),true);assert.equal(attendanceCanResume({...action,state:'conflict'}),false);
});
test('malformed, mismatching or stale response cannot acknowledge a pending action',async()=>{
 for(const data of [null,{status:'applied',marked_at:'bad',attendance_status:'checked_in'},{status:'applied',marked_at:at,attendance_status:'absent'}]) await assert.rejects(syncAttendanceViaRpc({rpc:async()=>({data,error:null})},action));
 await assert.rejects(syncAttendanceViaRpc({rpc:async()=>({data:{status:'conflict'},error:null})},action),OfflineAttendanceConflictError);
 await assert.rejects(syncAttendanceViaRpc({rpc:async()=>({data:null,error:{code:'42501'}})},action));
});
test('reload and account switch preserve persisted syncing action and baseline, no cross-account write',()=>{
 const map=new Map();const old=globalThis.window;
 globalThis.window={localStorage:{getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v)}};
 try{
  appendCompetitionDayAttendanceActions(action.userId,[action]);updateCompetitionDayAttendanceAction(action.userId,action.id,{state:'syncing'});
  assert.equal(readCompetitionDayAttendanceQueue('actor-b').length,0);
  assert.throws(()=>appendCompetitionDayAttendanceActions('actor-b',[action]));
  const saved=readCompetitionDayAttendanceQueue(action.userId)[0];assert.equal(saved.state,'syncing');assert.equal(saved.baseExists,false);assert.equal(saved.id,action.id);
  updateCompetitionDayAttendanceAction(action.userId,action.id,{state:'conflict'});assert.equal(readCompetitionDayAttendanceQueue(action.userId)[0].state,'conflict');
 }finally{globalThis.window=old;}
});
test('both topology kits enforce optional cron secret and pinned actor pair, never expose values in web',()=>{
 for(const target of ['cpanel','vps']){
  const f=syntheticLayout(rev,target),review=()=>evaluateStagingLayout(f.topology,f.web,f.api,{revision:rev,target,fixture:true});
  assert.equal(review().status,'configuration-reviewable');
  f.api.CRON_SECRET='abc123XYZ_'.repeat(5);assert.equal(review().status,'blocked');
  f.api.TKD365_CRON_USER_ID='a1000000-0000-0000-0000-000000000001';assert.equal(review().status,'configuration-reviewable');
  f.web.TKD365_CRON_USER_ID=f.api.TKD365_CRON_USER_ID;assert.equal(review().status,'blocked');
 }
});
test('Jour J journals before send and only the RPC writes attendance',()=>{
 const s=readFileSync(root+'artifacts/tkd365pro/src/app/competition-day-execution/page.tsx','utf8');
 assert.match(s,/if \(applyLocal\('pending'\)\)/);assert.match(s,/syncAttendanceViaRpc\(supabase, action\)/);
 assert.doesNotMatch(s,/\.from\('competition_attendance'\)\.(insert|update|upsert|delete)/);
});
