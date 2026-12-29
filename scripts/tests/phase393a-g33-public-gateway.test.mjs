import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash,generateKeyPairSync} from 'node:crypto';
import {canonicalAddress,sourceAddress,sourceKey,parseGatewayConfig,parseArgs,parsePublicReply,PublicVerificationGateway} from '../../artifacts/api-server/src/lib/publicVerificationGateway.ts';
import {signArchive,verifyArchive} from '../release/g33-receipt-archive.mjs';
import {qualityPlan} from '../quality/plan.mjs';
import {isProtectedPath,canAccessProtectedPathForProfile} from '../../artifacts/tkd365pro/src/lib/routeAccess.ts';
const now=Date.parse('2026-12-29T12:00:00Z');
const secret=Buffer.alloc(32,7);
const token=role=>'e30.'+Buffer.from(JSON.stringify({role,exp:now/1000+600})).toString('base64url')+'.synthetic';
const env={SUPABASE_URL:'https://fixture.invalid',SUPABASE_ANON_KEY:'fixture-anon',TKD365_PUBLIC_VERIFY_GATEWAY_JWT:token('tkd365_g33_gateway'),TKD365_PUBLIC_VERIFY_RATE_KEY:secret.toString('base64url')};
const cfg=parseGatewayConfig(env,now);
const args={p_category:'document',p_reference:'11111111-1111-1111-1111-111111111111',p_fingerprint:'a'.repeat(64),p_number:null};
const result={status:'verified',kind:'diplome_grade',document_state:'current',period:null,version:1,checked_at:'2026-12-29T12:00:00Z',receipt_id:args.p_reference,seal:'b'.repeat(64),current_entitlement_verified:false};
const reply=v=>new Response(JSON.stringify(v),{headers:{'content-type':'application/json'}});
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
test('socket IP normalized; forwarded spoof ignored; exact trusted proxy requires one validated address',()=>{
 assert.equal(canonicalAddress('::ffff:192.0.2.7'),'192.0.2.7');assert.equal(canonicalAddress('::ffff:c000:207'),'192.0.2.7');
 assert.equal(canonicalAddress('2001:db8::1'),'2001:0db8:0000:0000:0000:0000:0000:0001');
 assert.equal(sourceAddress('192.0.2.7','198.51.100.1',new Set()),'192.0.2.7');
 assert.equal(sourceAddress('::ffff:192.0.2.7','198.51.100.1',new Set(['192.0.2.7'])),'198.51.100.1');
 for(const bad of ['198.51.100.1, 192.0.2.7',undefined,['198.51.100.1'],'fe80::1%eth0','bad'])assert.equal(sourceAddress('192.0.2.7',bad,new Set(['192.0.2.7'])),null);
});
test('shared daily pseudonym coalesces IPv6 /64, changes daily and never contains raw IP',()=>{
 const x=sourceKey(canonicalAddress('2001:db8:12:34::1'),secret,now);
 assert.match(x,/^[a-f0-9]{64}$/);assert.equal(x,sourceKey(canonicalAddress('2001:db8:12:34::abcd'),secret,now));
 assert.notEqual(x,sourceKey(canonicalAddress('2001:db8:12:35::1'),secret,now));assert.notEqual(x,sourceKey(canonicalAddress('2001:db8:12:34::1'),secret,now+86400000));
});
test('configuration fails closed; no service role, HTTP, weak key or expired JWT',()=>{
 assert.ok(cfg);for(const override of [{SUPABASE_URL:'http://fixture.invalid'},{SUPABASE_URL:'https://fixture.invalid/path'},{TKD365_PUBLIC_VERIFY_GATEWAY_JWT:token('service_role')},{TKD365_PUBLIC_VERIFY_RATE_KEY:'short'},{TKD365_PUBLIC_VERIFY_TRUSTED_PROXIES:'0.0.0.0/0'}])assert.equal(parseGatewayConfig({...env,...override},now),null);
 assert.equal(parseGatewayConfig(env,now+601000),null);
});
test('exact input and response schemas reject identifiers beyond proof and any added metadata',()=>{
 assert.deepEqual(parseArgs(args),args);assert.equal(parseArgs({...args,name:'x'}),null);assert.equal(parseArgs({...args,p_number:'wrong'}),null);
 assert.equal(parseArgs({...args,p_category:'license',p_number:'x'.repeat(121)}),null);
 assert.deepEqual(parsePublicReply(result),result);
 for(const v of [{...result,name:'Private'},{status:'busy',detail:'x'},{...result,kind:['diplome_grade']},{...result,document_state:['current']},{...result,current_entitlement_verified:true}])assert.equal(parsePublicReply(v),null);
});
test('transport sends only dedicated server token, proof and HMAC; verified/unavailable/busy are distinct',async()=>{
 let calls=0;
 const g=new PublicVerificationGateway(async(url,init)=>{
  calls++;assert.equal(url,'https://fixture.invalid/rest/v1/rpc/phase393a_g33_verify');assert.equal(init.headers.authorization,'Bearer '+cfg.jwt);
  assert.equal(init.headers.apikey,env.SUPABASE_ANON_KEY);assert.equal(init.redirect,'error');assert.equal(init.cache,'no-store');
  const body=JSON.parse(init.body);assert.deepEqual(body,{...args,p_source_key:sourceKey('192.0.2.7',secret,now)});
  return reply(calls===1?result:calls===2?{status:'unavailable'}:{status:'busy'});
 },()=>now);
 assert.deepEqual(await g.verify(cfg,'192.0.2.7','198.51.100.10',args),{status:200,body:result});
 assert.equal((await g.verify(cfg,'192.0.2.7',null,args)).status,200);
 assert.equal((await g.verify(cfg,'192.0.2.7',null,args)).status,429);
 assert.equal((await g.verify(null,'192.0.2.7',null,args)).status,503);
 assert.equal((await g.verify(cfg,'192.0.2.7',null,{...args,extra:1})).status,400);assert.equal(calls,3);
});
test('local limits and circuit recovery are bounded and do not retry or claim stale verification',async()=>{
 let clock=now,calls=0;const g=new PublicVerificationGateway(async()=>{calls++;return calls<=3?new Response('private failure',{status:500}):reply(result);},()=>clock);
 for(let i=0;i<3;i++)assert.equal((await g.verify(cfg,'192.0.2.7',null,args)).status,503);
 assert.equal((await g.verify(cfg,'192.0.2.8',null,args)).status,503);assert.equal(calls,3);
 clock+=15001;assert.equal((await g.verify(cfg,'192.0.2.7',null,args)).status,200);assert.equal(calls,4);
 const bounded=new PublicVerificationGateway(async()=>reply({status:'unavailable'}),()=>now);
 for(let i=0;i<24;i++)assert.equal((await bounded.verify(cfg,'192.0.2.7',null,args)).status,200);
 assert.equal((await bounded.verify(cfg,'192.0.2.7',null,args)).status,429);
 assert.equal((await bounded.verify(cfg,'192.0.2.8',null,args)).status,200);
});
test('two gateway instances share source pseudonym and can fail independently without a legacy fallback',async()=>{
 const observed=[];const healthy=new PublicVerificationGateway(async(url,init)=>{observed.push(JSON.parse(init.body).p_source_key);assert.match(url,/phase393a_g33_verify$/);return reply(result);},()=>now);
 const failed=new PublicVerificationGateway(async(url,init)=>{observed.push(JSON.parse(init.body).p_source_key);assert.match(url,/phase393a_g33_verify$/);throw Error('synthetic outage');},()=>now);
 assert.equal((await failed.verify(cfg,'192.0.2.7',null,args)).status,503);
 assert.equal((await healthy.verify(cfg,'::ffff:192.0.2.7',null,args)).status,200);
 assert.equal(observed.length,2);assert.equal(observed[0],observed[1]);
});
test('maximum concurrent requests and oversized upstream responses fail closed',async()=>{
 let release;const hold=new Promise(r=>{release=r;});
 const g=new PublicVerificationGateway(async()=>{await hold;return reply(result);},()=>now);
 const running=Array.from({length:24},(_,i)=>g.verify(cfg,'192.0.2.'+(i+1),null,args));
 assert.equal((await g.verify(cfg,'192.0.2.99',null,args)).status,503);release();
 assert.ok((await Promise.all(running)).every(x=>x.status===200));
 const large=new PublicVerificationGateway(async()=>new Response('x'.repeat(4097)),()=>now);
 assert.equal((await large.verify(cfg,'192.0.2.7',null,args)).status,503);
});
test('offline archive signature is reproducible and pinned; modified manifest, wrong key and private data rejected',()=>{
 const {privateKey,publicKey}=generateKeyPairSync('ed25519');
 const priv=privateKey.export({type:'pkcs8',format:'pem'}),pub=publicKey.export({type:'spki',format:'pem'});
 const id=createHash('sha256').update(publicKey.export({type:'spki',format:'der'})).digest('hex');
 const record={id:args.p_reference,checked_at:'2026-12-29T10:01:00Z',kind:'license',document_state:'issued',period:'elapsed',version:null,proof_commitment:'c'.repeat(64),seal_sha256:'d'.repeat(64)};
 const manifest=JSON.stringify({schema:'tkd365.g33.receipt-archive.v1',hour:'2026-12-29T10:00:00Z',sealed_at:'2026-12-29T11:00:00Z',count:1,receipts:[record]});
 const sha256=createHash('sha256').update(manifest).digest('hex');
 const archive={status:'sealed',manifest,sha256,receipt_count:1,hour:'2026-12-29T10:00:00Z'};
 const signed=signArchive(archive,priv,id);assert.deepEqual(signArchive(archive,priv,id),signed);
 assert.equal(verifyArchive(signed,pub,id).receipt_count,1);assert.throws(()=>verifyArchive({...signed,manifest:manifest.replace('elapsed','within_dates')},pub,id));
 assert.throws(()=>verifyArchive(signed,generateKeyPairSync('ed25519').publicKey.export({type:'spki',format:'pem'}),id));
 const bad=manifest.replace('"period"','"name":"Private","period"');
 assert.throws(()=>signArchive({...archive,manifest:bad,sha256:createHash('sha256').update(bad).digest('hex')},priv,id));
});
test('anonymous portal, strict HTTP and private supervision wired; rehearsal registered',()=>{
 for(const p of ['/verify-documents','/verify-license','/verify-institutional'])assert.equal(isProtectedPath(p),false);
 assert.equal(isProtectedPath('/super-admin-public-verification'),true);
 assert.equal(canAccessProtectedPathForProfile('/super-admin-public-verification',{role:'federation',is_active:true,is_super_admin:false}),false);
 assert.equal(canAccessProtectedPathForProfile('/super-admin-public-verification',{role:'federation',is_active:true,is_super_admin:true}),true);
 const portal=read('artifacts/tkd365pro/src/components/PublicDocumentPortal.tsx');
 assert.match(portal,/credentials:'omit'/);assert.doesNotMatch(portal,/\.rpc\(/);
 const app=read('artifacts/api-server/src/app.ts');assert.match(app,/app\.post\('\/api\/public\/verify-document',express\.json\(\{limit:'1kb'/);
 assert.match(read('artifacts/tkd365pro/src/lib/supabase/client.ts'),/headers\.delete\(key\)/);
 const sql=read('scripts/schema/phase393a-g33-public-gateway-candidate.sql');
 assert.match(sql,/FOR UPDATE/);assert.match(sql,/pg_advisory_xact_lock_shared/);assert.match(sql,/ENABLE ROW LEVEL SECURITY/);
 assert.match(sql,/REVOKE ALL ON FUNCTION public\.phase393a_g32_verify_document/);assert.match(sql,/GRANT EXECUTE ON FUNCTION public\.phase393a_g33_verify[^\n]+ TO tkd365_g33_gateway/);
 assert.match(read('scripts/schema/run-business-rehearsal.mjs'),/PHASE393A_G33_PROBES_PASSED/);
 assert.ok(qualityPlan('quick')[0].command.some(x=>x.includes('phase393a-g33-public-gateway')));
});
