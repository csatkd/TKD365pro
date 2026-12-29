import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {digest} from '../release/g34-trust-chain.mjs';
import {validateInventory} from '../release/g36-recovery.mjs';
import {probePublic,runMonitor,monitorConfig} from '../release/g36-monitor.mjs';
import {qualityPlan} from '../quality/plan.mjs';
import {isProtectedPath,canAccessProtectedPathForProfile} from '../../artifacts/tkd365pro/src/lib/routeAccess.ts';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
const h='a'.repeat(64),item={hour:'2026-12-28T01:00:00Z',package_sha256:h,manifest_sha256:'b'.repeat(64),key_id:'c'.repeat(64),receipt_count:1,eligibility:'eligible'};
const inventory={schema:'tkd365.g36.inventory.v1',id:randomUUID(),from:'2026-12-28T00:00:00Z',until:'2026-12-29T00:00:00Z',captured_at:'2026-12-29T00:01:00Z',ledger_head:h,expected_count:1,missing_eligible_hours:0,packages:[item]};
const b=v=>Buffer.from(JSON.stringify(v));
const response=(status,body)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json'}});
test('inventory is bound to independent exact bytes and closed ordered interval',()=>{
 assert.deepEqual(validateInventory(b(inventory),digest(b(inventory))),inventory);
 assert.throws(()=>validateInventory(b(inventory),'f'.repeat(64)),/INDEPENDENT_PIN/);
 for(const v of [{...inventory,expected_count:2},{...inventory,extra:1},{...inventory,captured_at:inventory.from},{...inventory,missing_eligible_hours:25},{...inventory,expected_count:2,packages:[item,item]},{...inventory,packages:[{...item,hour:inventory.until}]},{...inventory,packages:[{...item,key_id:'../escape'}]}])assert.throws(()=>validateInventory(b(v),digest(b(v))));
});
test('synthetic probe is anonymous, no identity, redirect, session or credentials',async()=>{
 let calls=0;const p=await probePublic('https://fixture.invalid',async(url,o)=>{calls++;assert.equal(url,'https://fixture.invalid/api/public/verify-document');assert.equal(o.credentials,'omit');assert.equal(o.redirect,'error');assert.equal(o.cache,'no-store');assert.deepEqual(Object.keys(o.headers),['content-type']);const body=JSON.parse(o.body);assert.equal(body.p_category,'document');assert.equal(body.p_number,null);assert.equal(body.p_fingerprint,'0'.repeat(64));assert.match(body.p_reference,/^[a-f0-9-]{36}$/);return response(200,{status:'unavailable'});},()=>10);
 assert.deepEqual(p,{probe:'responsive',ms:0});assert.equal(calls,1);
 assert.deepEqual(await probePublic(null,()=>{throw Error('network');}),{probe:'not_tested',ms:null});
 await assert.rejects(()=>probePublic('https://fixture.invalid/private'),/APPROVED_HTTPS_ORIGIN/);
});
test('probe handles limits, outage, authentication gate and rejects unexpected disclosure',async()=>{
 for(const [status,body,result] of [[429,{status:'busy'},'limited'],[503,{status:'unavailable'},'unavailable'],[401,{status:'unavailable'},'unexpected'],[200,{status:'unavailable',private:'unexpected'},'unexpected'],[200,{status:'valid'},'unexpected']]){
  assert.equal((await probePublic('https://fixture.invalid',async()=>response(status,body))).probe,result);
 }
 assert.equal((await probePublic('https://fixture.invalid',async()=>response(200,{status:'x'.repeat(5000)}))).probe,'unavailable');
 assert.equal((await probePublic('https://fixture.invalid',async()=>{throw Error('transport');})).probe,'unavailable');
});
test('monitor RPC input and output bounded; one call and no secret or personal data',async()=>{
 const output={status:'recorded',observation_id:randomUUID(),alerts:['exercise_stale'],seal:h};let calls=0;
 assert.deepEqual(await runMonitor(async args=>{calls++;assert.deepEqual(args,{p_probe:'not_tested',p_ms:null});return output;},{probe:'not_tested',ms:null}),output);assert.equal(calls,1);
 await assert.rejects(()=>runMonitor(async()=>output,{probe:'responsive',ms:null}),/PROBE/);
 await assert.rejects(()=>runMonitor(async()=>({...output,alerts:['private']}),{probe:'responsive',ms:1}),/MONITOR_RESPONSE/);
 await assert.rejects(()=>runMonitor(async()=>({...output,extra:'secret'}),{probe:'responsive',ms:1}),/MONITOR_RESPONSE/);
});
test('tick explicitly disabled by default and rejects privileged keys or incorrect scoped role',()=>{
 const token=role=>'e30.'+Buffer.from(JSON.stringify({role,exp:Math.floor(Date.now()/1000)+60})).toString('base64url')+'.synthetic';
 const env={TKD365_G36_ENABLED:'true',SUPABASE_URL:'https://fixture.invalid',SUPABASE_ANON_KEY:token('anon'),TKD365_G36_MONITOR_JWT:token('tkd365_g36_monitor')};
 assert.equal(monitorConfig(env).url,'https://fixture.invalid');
 for(const e of [{...env,TKD365_G36_ENABLED:'false'},{...env,SUPABASE_ANON_KEY:token('service_role')},{...env,SUPABASE_ANON_KEY:'sb_secret_synthetic'},{...env,TKD365_G36_MONITOR_JWT:token('authenticated')},{...env,SUPABASE_URL:'http://fixture.invalid'}])assert.throws(()=>monitorConfig(e));
});
test('separate private governance, no public portal changes, sealed candidate wired to rehearsal',()=>{
 for(const p of ['/verify-documents','/verify-license','/verify-institutional'])assert.equal(isProtectedPath(p),false);
 const p='/super-admin-continuity-center';assert.equal(isProtectedPath(p),true);assert.equal(canAccessProtectedPathForProfile(p,{role:'federation',is_active:true,is_super_admin:false}),false);
 const sql=read('scripts/schema/phase393a-g36-continuity-candidate.sql');
 assert.match(sql,/tkd365_g36_monitor NOLOGIN NOINHERIT NOBYPASSRLS/);assert.match(sql,/tkd365_g36_recovery NOLOGIN NOINHERIT NOBYPASSRLS/);
 assert.match(sql,/phase393a_history_immutable/);assert.match(sql,/e.actor IS DISTINCT FROM me/);assert.match(sql,/integrity_archive'=ANY/);assert.match(sql,/integrity_queue'=ANY/);
 assert.match(read('scripts/schema/run-business-rehearsal.mjs'),/PHASE393A_G36_PROBES_PASSED/);
 assert.ok(qualityPlan('quick')[0].command.some(x=>x.includes('phase393a-g36-continuity')));
 assert.match(read('artifacts/tkd365pro/src/app/super-admin-continuity-center/page.tsx'),/useSuperAdminGuard/);
 assert.doesNotMatch(read('artifacts/tkd365pro/src/components/PublicDocumentPortal.tsx'),/phase393a_g36|G36/);
});
