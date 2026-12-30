import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {validateClaim} from '../release/g35-archive-job.mjs';
import {workerConfig,createWorkerRpc,runArchiveCycle} from '../release/g35-worker.mjs';
import {qualityPlan} from '../quality/plan.mjs';
import {isProtectedPath,canAccessProtectedPathForProfile} from '../../artifacts/tkd365pro/src/lib/routeAccess.ts';
const now=Date.now(),hour=new Date(Math.floor(now/3600000)*3600000-7200000).toISOString().replace('.000Z','Z'),until=new Date(Math.floor(now/1000)*1000+300000).toISOString().replace('.000Z','Z');
const claim={status:'claimed',job_id:randomUUID(),hour,phase:'prepare',lease_id:randomUUID(),lease_until:until,attempt:1,manifest_sha256:null,spool_sha256:null};
const sha='a'.repeat(64),spool='b'.repeat(64),pkg='c'.repeat(64),seal='d'.repeat(64);
const attest={...claim,phase:'attest',manifest_sha256:sha,spool_sha256:spool};
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
const fake=(c,anchorStatus='pending',errorMethod=null)=>{
 const calls=[];const rpc=async(name,args)=>{calls.push({name,args});if(name===errorMethod)throw Error('ambiguous synthetic transport failure');if(name==='discover')return 1;if(name==='claim')return c;if(name==='prepare')return {status:'sealed'};if(name==='anchor_status')return anchorStatus;if(['complete','defer'].includes(name))return seal;throw Error(name);};return {calls,rpc};
};
const local=(c=attest)=>({prepare:async()=>({job_id:c.job_id,manifest_sha256:sha,spool_sha256:spool,state:'awaiting_timestamp'}),response:async()=>Buffer.from('synthetic'),
 finalize:async()=>({job_id:c.job_id,hour:c.hour,spool_sha256:spool,manifest_sha256:sha,package_sha256:pkg,copies_verified:2,state:'awaiting_independent_anchor'}),handoff:async()=>{}});
test('claim binds phase, closed UTC hour, lease, attempts and spool hash',()=>{
 assert.equal(validateClaim(claim,'prepare',now).job_id,claim.job_id);assert.equal(validateClaim(attest,'attest',now).spool_sha256,spool);
 for(const c of [{...claim,lease_until:new Date(now-2000).toISOString().replace(/\.\d{3}Z$/,'Z')},{...claim,attempt:7},{...claim,job_id:'../../sentinel'},{...claim,spool_sha256:spool},{...attest,spool_sha256:null},{...claim,extra:'private'}])assert.throws(()=>validateClaim(c,c.phase,now));
});
test('worker role and endpoint are narrowly scoped, no service role or user token',async()=>{
 const token=role=>'e30.'+Buffer.from(JSON.stringify({role,exp:Math.floor(now/1000)+60})).toString('base64url')+'.synthetic';
 const env={SUPABASE_URL:'https://fixture.invalid',SUPABASE_ANON_KEY:'fixture',TKD365_G35_WORKER_JWT:token('tkd365_g35_worker')};
 assert.ok(workerConfig(env,now));assert.equal(workerConfig({...env,TKD365_G35_WORKER_JWT:token('service_role')},now),null);assert.equal(workerConfig({...env,SUPABASE_URL:'http://fixture.invalid'},now),null);assert.equal(workerConfig({...env,SUPABASE_ANON_KEY:token('service_role')},now),null);assert.equal(workerConfig({...env,SUPABASE_ANON_KEY:'sb_secret_synthetic'},now),null);
 let calls=0;const rpc=createWorkerRpc(workerConfig(env,now),async(url,opts)=>{calls++;assert.equal(url,'https://fixture.invalid/rest/v1/rpc/phase393a_g35_claim');assert.equal(opts.redirect,'error');assert.equal(opts.headers.authorization,'Bearer '+env.TKD365_G35_WORKER_JWT);return new Response(JSON.stringify({status:'idle'}));});
 assert.deepEqual(await rpc('claim',{}),{status:'idle'});await assert.rejects(()=>rpc('anchor_archive',{}),/RPC_SCOPE/);assert.equal(calls,1);
});
test('preparation advances only after durable handoff and preserves manifest/spool commitment',async()=>{
 const x=fake(claim);const out=await runArchiveCycle(x.rpc,local(claim),now);
 assert.deepEqual(x.calls.map(x=>x.name),['discover','claim','prepare','defer']);assert.equal(out.state,'awaiting_timestamp');
 assert.equal(x.calls.at(-1).args.p_manifest,sha);assert.equal(x.calls.at(-1).args.p_spool,spool);
 const failing=fake(claim);await runArchiveCycle(failing.rpc,{...local(claim),prepare:async()=>{throw Error('trust failure');}},now);
 assert.equal(failing.calls.at(-1).args.p_outcome,'trust_review');assert.ok(!Object.hasOwn(failing.calls.at(-1).args,'p_spool'));
});
test('missing TSA response is deferred and absence of independent anchor cannot complete',async()=>{
 const x=fake(attest);await runArchiveCycle(x.rpc,{...local(),response:async()=>null},now);assert.deepEqual(x.calls.map(x=>x.name),['discover','claim','defer']);assert.equal(x.calls.at(-1).args.p_outcome,'awaiting_timestamp');
 const y=fake(attest,'pending');let handoff=0;const out=await runArchiveCycle(y.rpc,{...local(),handoff:async()=>{handoff++;}},now);assert.equal(handoff,1);assert.equal(out.state,'awaiting_anchor');assert.ok(!y.calls.some(x=>x.name==='complete'));
});
test('completion requires eligible anchor, exact evidence and two copies; quarantine is not success',async()=>{
 const x=fake(attest,'eligible');assert.equal((await runArchiveCycle(x.rpc,local(),now)).state,'completed');assert.deepEqual(x.calls.map(x=>x.name),['discover','claim','anchor_status','complete']);assert.equal(x.calls.at(-1).args.p_package,pkg);
 const y=fake(attest,'blocked');assert.equal((await runArchiveCycle(y.rpc,local(),now)).state,'trust_review');assert.ok(!y.calls.some(x=>x.name==='complete'));
 const z=fake(attest,'eligible');assert.equal((await runArchiveCycle(z.rpc,{...local(),finalize:async()=>({...await local().finalize(),copies_verified:1})},now)).state,'custody_review');assert.ok(!z.calls.some(x=>x.name==='anchor_status'));
});
test('ambiguous RPC failure never triggers retries or claims completion',async()=>{
 const x=fake(attest,'eligible','complete');await assert.rejects(()=>runArchiveCycle(x.rpc,local(),now),/ambiguous/);
 assert.equal(x.calls.filter(v=>v.name==='complete').length,1);assert.ok(!x.calls.some(v=>v.name==='defer'));
});
test('G35 isolated operations and sealed SQL queue; all public portal paths remain open',()=>{
 for(const p of ['/verify-documents','/verify-license','/verify-institutional'])assert.equal(isProtectedPath(p),false);
 assert.equal(isProtectedPath('/super-admin-archive-operations'),true);
 assert.equal(canAccessProtectedPathForProfile('/super-admin-archive-operations',{role:'federation',is_active:true,is_super_admin:false}),false);
 const sql=read('scripts/schema/phase393a-g35-archive-operations-candidate.sql');
 assert.match(sql,/tkd365_g35_worker NOLOGIN NOINHERIT NOBYPASSRLS/);assert.match(sql,/pg_advisory_xact_lock\(365,350\)/);assert.match(sql,/phase393a_history_immutable/);assert.match(sql,/Independent eligible anchor required/);
 assert.match(read('scripts/schema/run-business-rehearsal.mjs'),/PHASE393A_G35_PROBES_PASSED/);
 assert.ok(qualityPlan('quick')[0].command.some(x=>x.includes('phase393a-g35-archive-operations')));
 assert.doesNotMatch(read('artifacts/tkd365pro/src/components/PublicDocumentPortal.tsx'),/phase393a_g35|G35/);
 assert.match(read('artifacts/tkd365pro/src/app/super-admin-archive-operations/page.tsx'),/useSuperAdminGuard/);
});
