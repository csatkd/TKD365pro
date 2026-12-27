import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolvePhaseStaffRecipient} from '../../artifacts/api-server/src/legacy/routes/competition/phase-recipient.ts';
const creator='10000000-0000-0000-0000-000000000001';
const other='10000000-0000-0000-0000-000000000002';
const profile={id:creator,role:'federation',is_active:true,account_locked:false,is_independent_organizer:false,email:'owner@example.invalid',full_name:'Synthetic'};
function mock(data,error=null){
 const calls=[];return {calls,client:{from(table){calls.push(['table',table]);return {select(fields){calls.push(['fields',fields]);return this;},eq(col,value){calls.push(['where',col,value]);return this;},maybeSingle:async()=>({data,error})}}}};
}
test('canonical recipient lookup is exact and returns a minimal projection',async()=>{
 const {client,calls}=mock(profile);
 const r=await resolvePhaseStaffRecipient(client,creator);
 assert.deepEqual(calls.filter(x=>x[0]!=='fields'),[['table','user_profiles'],['where','id',creator]]);
 assert.deepEqual(r,{status:'verified',recipient:{id:creator,email:'owner@example.invalid',full_name:'Synthetic'}});
});
test('unverified owner, profile mismatch, inactive or locked account and independent organizer are denied',async()=>{
 for(const p of [null,{...profile,id:other},{...profile,is_active:null},{...profile,account_locked:true},{...profile,account_locked:null},{...profile,is_independent_organizer:true},{...profile,is_independent_organizer:null},{...profile,role:'club'}]){
  const {client}=mock(p);assert.equal((await resolvePhaseStaffRecipient(client,creator)).recipient,null);
 }
 const {client,calls}=mock(profile);
 for(const id of [null,undefined,'Club name','not-uuid']) assert.equal((await resolvePhaseStaffRecipient(client,id)).recipient,null);
 assert.equal(calls.length,0);
});
test('legacy role spelling is not accepted and lookup errors remain private',async()=>{
 for(const role of ['admin','staff','unknown']){
  const {client}=mock({...profile,role});assert.equal((await resolvePhaseStaffRecipient(client,creator)).recipient,null);
 }
 const staff=mock({...profile,role:'athlete',is_admin:true});
 assert.equal((await resolvePhaseStaffRecipient(staff.client,creator)).status,'verified');
 const malformed=mock({...profile,email:'bad\r\n@example.invalid'});
 assert.equal((await resolvePhaseStaffRecipient(malformed.client,creator)).recipient.email,null);
 const failed=mock(null,{message:'synthetic-private'});
 const r=await resolvePhaseStaffRecipient(failed.client,creator);
 assert.equal(r.status,'lookup_failed');assert.doesNotMatch(JSON.stringify(r),/synthetic-private/);
});
test('both legacy notification consumers use canonical scoped resolver; participant workflow remains separate',()=>{
 const read=path=>readFileSync(new URL('../../artifacts/api-server/src/legacy/routes/'+path,import.meta.url),'utf8');
 const workflow=read('competition/workflow-transition/route.ts'),email=read('email/competition-phase-transition/route.ts');
 for(const source of [workflow,email]) {
  assert.doesNotMatch(source,/\.from\(['"]profiles['"]\)/);
  assert.match(source,/resolvePhaseStaffRecipient\(supabase, competition\.created_by\)/);
 }
 assert.match(workflow,/api\/competition\/workflow-step-notify/);
 assert.match(email,/workflow\?\.phase !== toPhase/);
 assert.doesNotMatch(email,/nameOverride|batch\[idx\]\.email/);
});
