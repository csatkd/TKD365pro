import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {createHash,generateKeyPairSync,randomUUID,X509Certificate} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync,unlinkSync,symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {ZERO,digest,publicIdentity,loadPolicy,timestampQuery,timestampProof,verifyTimestamp,signEvent,eventTimestampBytes,eventRecord,verifyLedger,appendEvent,archiveTimestampBytes,sealPackage,verifyPackage,replicatePackage,restorePackage} from '../release/g34-trust-chain.mjs';
import {signArchive} from '../release/g33-receipt-archive.mjs';
import {prepareSpool,finalizeSpool} from '../release/g35-archive-job.mjs';
import {loadWitnessPolicy,signAnchor,anchorTimestampBytes,sealAnchor,verifyAnchor,verifyAnchorChain,qualifyLogicalPair} from '../release/g37-witness.mjs';
import {backupSnapshot} from '../release/g36-recovery.mjs';
import {PublicVerificationGateway,parseGatewayConfig} from '../../artifacts/api-server/src/lib/publicVerificationGateway.ts';
import {qualityPlan} from '../quality/plan.mjs';
import {isProtectedPath} from '../../artifacts/tkd365pro/src/lib/routeAccess.ts';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
const dir=mkdtempSync(join(tmpdir(),'tkd365-g34-test-'));
const oid='1.3.6.1.4.1.55555.34.1'; // synthetic, never an institutional policy
const clock=()=>Date.now();
const ssl=(args)=>execFileSync('/usr/bin/openssl',args,{cwd:dir,env:{PATH:'/usr/bin:/bin',HOME:dir,LANG:'C',LC_ALL:'C',TZ:'UTC'},timeout:20000,maxBuffer:1024*1024,stdio:['ignore','pipe','pipe']});
const key=()=>{const pair=generateKeyPairSync('ed25519');return {...publicIdentity(pair.publicKey),pem:pair.privateKey.export({type:'pkcs8',format:'pem'})};};
const roots=[key(),key(),key()],first=key(),second=key();
let rawPolicy,policy,pin,tsa,ledger,head,archive,package1,firstEvent,firstProof;
function stamp(data,pol=policy,tsaId=tsa){
 const q=timestampQuery(data,pol,tsaId);writeFileSync(join(dir,'query.tsq'),q);
 ssl(['ts','-reply','-config','tsa.cnf','-queryfile','query.tsq','-out','response.tsr']);
 return timestampProof(q,readFileSync(join(dir,'response.tsr')),tsaId);
}
const body=(seq,previous,action,k,predecessor=null,reason)=>({seq,previous,request_id:randomUUID(),action,key_id:k.id,spki:['activate','rotate'].includes(action)?k.spki:null,predecessor,reason});
function signedEvent(b){
 const signatures=[signEvent(b,roots[0].pem,policy),signEvent(b,roots[1].pem,policy)];
 const proof=stamp(eventTimestampBytes(b,signatures,policy));return eventRecord(b,signatures,proof,policy);
}
const waitSecond=async()=>{const ms=1000-Date.now()%1000;await new Promise(r=>setTimeout(r,ms+25));};
before(()=>{
 // A short-lived test-only CA and a dedicated RFC3161 signing cert. No network or real identity.
 ssl(['req','-new','-newkey','rsa:2048','-nodes','-x509','-days','2','-subj','/CN=TKD365 Synthetic TSA CA','-addext','basicConstraints=critical,CA:TRUE','-addext','keyUsage=critical,keyCertSign,cRLSign','-keyout','ca.key','-out','ca.pem']);
 ssl(['req','-new','-newkey','rsa:2048','-nodes','-subj','/CN=TKD365 Synthetic Timestamp','-keyout','tsa.key','-out','tsa.csr']);
 writeFileSync(join(dir,'tsa.ext'),'basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature\nextendedKeyUsage=critical,timeStamping\nsubjectKeyIdentifier=hash\nauthorityKeyIdentifier=keyid,issuer\n');
 ssl(['x509','-req','-in','tsa.csr','-CA','ca.pem','-CAkey','ca.key','-CAcreateserial','-days','2','-sha256','-extfile','tsa.ext','-out','tsa.pem']);
 writeFileSync(join(dir,'serial'),'01\n');
 writeFileSync(join(dir,'tsa.cnf'),['[tsa]','default_tsa=issuer','[issuer]','serial=serial','crypto_device=builtin','signer_cert=tsa.pem','certs=ca.pem','signer_key=tsa.key','signer_digest=sha256','default_policy='+oid,'digests=sha256','accuracy=secs:1','ordering=yes','tsa_name=yes','ess_cert_id_chain=no','ess_cert_id_alg=sha256'].join('\n')+'\n');
 const ca=readFileSync(join(dir,'ca.pem'),'utf8');tsa=digest(new X509Certificate(readFileSync(join(dir,'tsa.pem'))).raw);
 rawPolicy=Buffer.from(JSON.stringify({schema:'tkd365.g34.policy.v1',roots:roots.map(({id,spki})=>({id,spki})),tsa:[{id:tsa,ca_pem:ca,ca_sha256:digest(Buffer.from(ca)),oid,status:'trusted'}]}));
 pin=digest(rawPolicy);policy=loadPolicy(rawPolicy,pin);
 ledger={schema:'tkd365.g34.key-ledger.v1',events:[]};head=ZERO;
 const b=body(1,ZERO,'activate',first,null,'initial');firstEvent=signedEvent(b);firstProof=firstEvent.timestamp;
 const v=appendEvent(ledger,policy,head,firstEvent);ledger=v.ledger;head=v.head;
 // A synthetic past-hour G33 receipt; no real identifiers.
 const h=new Date(Math.floor(Date.now()/3600000)*3600000-7200000).toISOString().replace('.000Z','Z');
 const checked=new Date(Date.parse(h)+60000).toISOString().replace('.000Z','Z');
 const sealed=new Date(Date.parse(h)+3600000).toISOString().replace('.000Z','Z');
 const manifest=JSON.stringify({schema:'tkd365.g33.receipt-archive.v1',hour:h,sealed_at:sealed,count:1,receipts:[{id:randomUUID(),checked_at:checked,kind:'license',document_state:'issued',period:'elapsed',version:null,proof_commitment:'a'.repeat(64),seal_sha256:'b'.repeat(64)}]});
 archive=signArchive({status:'sealed',manifest,sha256:digest(manifest),receipt_count:1,hour:h},first.pem,first.id);
 package1=sealPackage(archive,stamp(archiveTimestampBytes(archive,ledger,policy,head)),ledger,policy,head);
});
after(()=>rmSync(dir,{recursive:true,force:true}));
test('root policy pin, three distinct roots, pinned TSA certificate and denied substitution',()=>{
 assert.throws(()=>loadPolicy(rawPolicy,'f'.repeat(64)),/POLICY_PIN/);
 const bad=JSON.parse(rawPolicy);bad.roots[2]=bad.roots[0];const b=Buffer.from(JSON.stringify(bad));
 assert.throws(()=>loadPolicy(b,digest(b)),/POLICY_ROOT/);
 assert.equal(verifyLedger(ledger,policy,head).active,first.id);
 const q=JSON.parse(rawPolicy);q.tsa[0].id='e'.repeat(64);
 const p=Buffer.from(JSON.stringify(q));const fake=loadPolicy(p,digest(p));
 assert.throws(()=>verifyTimestamp(eventTimestampBytes(firstEvent.body,firstEvent.signatures,policy),{...firstProof,tsa_id:'e'.repeat(64)},fake),/TIMESTAMP_VERIFICATION/);
});
test('two distinct root signatures and exact chain checkpoint are mandatory',()=>{
 const b=body(2,head,'rotate',second,first.id,'scheduled_rotation');
 const s=signEvent(b,roots[0].pem,policy);
 assert.throws(()=>eventTimestampBytes(b,[s,s],policy),/ROOT_QUORUM/);
 assert.throws(()=>signEvent(b,first.pem,policy),/ROOT_NOT_PINNED/);
 assert.throws(()=>eventTimestampBytes({...b,reason:'invalid'},[s,signEvent(b,roots[1].pem,policy)],policy),/EVENT_BODY/);
 assert.throws(()=>verifyLedger({schema:ledger.schema,events:[]},policy,head),/LEDGER_CHECKPOINT/);
 assert.throws(()=>verifyLedger(ledger,policy,ZERO),/LEDGER_CHECKPOINT/);
});
test('real synthetic RFC3161 token binds bytes, nonce, policy and signer; modified bytes rejected',()=>{
 const data=eventTimestampBytes(firstEvent.body,firstEvent.signatures,policy);
 assert.match(verifyTimestamp(data,firstProof,policy),/^\d{4}-/);
 assert.throws(()=>verifyTimestamp(Buffer.concat([data,Buffer.from('x')]),firstProof,policy),/TIMESTAMP_VERIFICATION/);
 const another=timestampQuery(data,policy,tsa).toString('base64');assert.throws(()=>verifyTimestamp(data,{...firstProof,query:another},policy),/TIMESTAMP_VERIFICATION/);
 const revoked=JSON.parse(rawPolicy);revoked.tsa[0].status='revoked';const r=Buffer.from(JSON.stringify(revoked));assert.throws(()=>verifyTimestamp(data,firstProof,loadPolicy(r,digest(r))),/TSA_UNTRUSTED/);
});
test('exact G33 archive and trusted timestamp bound to package hash, altered evidence fails',()=>{
 const a=verifyPackage(package1.raw,ledger,policy,head,package1.anchor.package_sha256);
 assert.equal(a.key_id,first.id);assert.equal(a.receipt_count,1);assert.equal(a.manifest_sha256,archive.sha256);
 const p=JSON.parse(package1.raw);p.signed_archive.signature='x'+p.signed_archive.signature.slice(1);
 const raw=Buffer.from(JSON.stringify(p));assert.throws(()=>verifyPackage(raw,ledger,policy,head,package1.anchor.package_sha256),/PACKAGE_ANCHOR/);
 assert.throws(()=>verifyPackage(raw,ledger,policy,head,digest(raw)));
});
test('two replicas, exclusive restoration, damaged primary recovered from secondary, both bad fail closed',()=>{
 const p=join(dir,'primary'),s=join(dir,'secondary'),r=join(dir,'restore');for(const d of [p,s,r])mkdirSync(d);
 const sha=package1.anchor.package_sha256;
 assert.throws(()=>replicatePackage(package1.raw,ledger,policy,head,sha,p,p),/REPLICA_SEPARATION/);
 const result=replicatePackage(package1.raw,ledger,policy,head,sha,p,s);assert.equal(result.copies_verified,2);
 assert.equal(replicatePackage(package1.raw,ledger,policy,head,sha,p,s).copies_verified,2);
 const file=sha+'.json';writeFileSync(join(p,file),'corrupt');
 assert.throws(()=>replicatePackage(package1.raw,ledger,policy,head,sha,p,s),/REPLICA_CONFLICT/);
 const out=join(r,'recovered.json');assert.equal(restorePackage(ledger,policy,head,sha,p,s,out).restored_from,'secondary');
 assert.deepEqual(readFileSync(out),package1.raw);assert.throws(()=>restorePackage(ledger,policy,head,sha,p,s,out));
 assert.throws(()=>restorePackage(ledger,policy,head,sha,p,s,join(p,'new.json')),/RESTORE_ISOLATION/);
 unlinkSync(join(s,file));symlinkSync(out,join(s,file));
 assert.throws(()=>restorePackage(ledger,policy,head,sha,p,s,join(r,'bad.json')),/RESTORE_UNAVAILABLE_OR_QUARANTINED/);
});
test('rotation preserves old timestamped archives, denies new old-key timestamps, revocation quarantines without deleting bytes',async()=>{
 await waitSecond();
 const v=appendEvent(ledger,policy,head,signedEvent(body(2,head,'rotate',second,first.id,'scheduled_rotation')));
 const retired=verifyLedger(v.ledger,policy,v.head);assert.equal(retired.active,second.id);assert.equal(retired.keys.get(first.id).state,'retired');
 assert.equal(verifyPackage(package1.raw,v.ledger,policy,v.head,package1.anchor.package_sha256).key_id,first.id);
 assert.throws(()=>archiveTimestampBytes(archive,v.ledger,policy,v.head),/ARCHIVE_SIGNING_KEY_NOT_ACTIVE/);
 const staleProof=stamp(archiveTimestampBytes(archive,ledger,policy,head));
 assert.throws(()=>sealPackage(archive,staleProof,v.ledger,policy,v.head),/ARCHIVE_TIME_WINDOW/);
 const bad=stamp(Buffer.from('not this archive'));assert.throws(()=>sealPackage(archive,bad,v.ledger,policy,v.head),/TIMESTAMP_VERIFICATION/);
 const other=appendEvent(v.ledger,policy,v.head,signedEvent(body(3,v.head,'revoke',first,null,'compromise')));
 assert.equal(verifyLedger(other.ledger,policy,other.head).keys.get(first.id).state,'revoked');
 assert.throws(()=>verifyPackage(package1.raw,other.ledger,policy,other.head,package1.anchor.package_sha256),/ARCHIVE_KEY_QUARANTINE/);
 assert.ok(package1.raw.length>0);
 assert.throws(()=>appendEvent(other.ledger,policy,other.head,signedEvent(body(4,other.head,'rotate',first,second.id,'scheduled_rotation'))),/KEY_TRANSITION/);
});
test('a TSA outage or quarantine cannot force login or interrupt the independent live G33 check',async()=>{
 const now=Date.now(),token='e30.'+Buffer.from(JSON.stringify({role:'tkd365_g33_gateway',exp:Math.floor(now/1000)+60})).toString('base64url')+'.synthetic';
 const cfg=parseGatewayConfig({SUPABASE_URL:'https://fixture.invalid',SUPABASE_ANON_KEY:'synthetic',TKD365_PUBLIC_VERIFY_GATEWAY_JWT:token,TKD365_PUBLIC_VERIFY_RATE_KEY:Buffer.alloc(32,9).toString('base64url')},now);
 const revoked=JSON.parse(rawPolicy);revoked.tsa[0].status='revoked';const r=Buffer.from(JSON.stringify(revoked));
 assert.throws(()=>verifyPackage(package1.raw,ledger,loadPolicy(r,digest(r)),head,package1.anchor.package_sha256));
 let calls=0;const gateway=new PublicVerificationGateway(async(url,init)=>{calls++;assert.match(url,/phase393a_g33_verify$/);assert.equal(init.headers.authorization,'Bearer '+token);return new Response(JSON.stringify({status:'unavailable'}));},()=>now);
 const reply=await gateway.verify(cfg,'192.0.2.34',null,{p_category:'document',p_reference:'11111111-1111-1111-1111-111111111111',p_fingerprint:'a'.repeat(64),p_number:null});
 assert.equal(reply.status,200);assert.deepEqual(reply.body,{status:'unavailable'});assert.equal(calls,1);
});
test('G35 real TSA handoff survives restart without replacing its query or response and verifies two replicas',()=>{
 const spool=join(dir,'g35-spool'),p=join(dir,'g35-primary'),s=join(dir,'g35-secondary');for(const d of [spool,p,s])mkdirSync(d);
 const m=JSON.parse(archive.manifest),now=Date.now();
 const c={status:'claimed',job_id:randomUUID(),hour:m.hour,phase:'prepare',lease_id:randomUUID(),lease_until:new Date(Math.floor(now/1000)*1000+300000).toISOString().replace('.000Z','Z'),attempt:1,manifest_sha256:null,spool_sha256:null};
 const input={status:'sealed',manifest:archive.manifest,sha256:archive.sha256,receipt_count:m.count,hour:m.hour};
 const firstHandoff=prepareSpool(c,input,first.pem,policy,ledger,head,tsa,spool,now);
 const query=readFileSync(join(spool,c.job_id+'.tsq'));
 assert.deepEqual(prepareSpool({...c,lease_id:randomUUID(),attempt:2},input,first.pem,policy,ledger,head,tsa,spool,now),firstHandoff);
 assert.deepEqual(readFileSync(join(spool,c.job_id+'.tsq')),query);
 writeFileSync(join(dir,'query.tsq'),query);ssl(['ts','-reply','-config','tsa.cnf','-queryfile','query.tsq','-out','response.tsr']);
 const response=readFileSync(join(dir,'response.tsr'));
 const attached={...c,lease_id:randomUUID(),phase:'attest',manifest_sha256:firstHandoff.manifest_sha256,spool_sha256:firstHandoff.spool_sha256};
 const result=finalizeSpool(attached,response,policy,ledger,head,spool,p,s,Date.now());
 assert.equal(result.copies_verified,2);assert.equal(result.state,'awaiting_independent_anchor');
 assert.deepEqual(finalizeSpool(attached,response,policy,ledger,head,spool,p,s,Date.now()),result);
 assert.throws(()=>finalizeSpool({...attached,spool_sha256:'f'.repeat(64)},response,policy,ledger,head,spool,p,s,Date.now()),/SPOOL_ANCHOR/);
 ssl(['ts','-reply','-config','tsa.cnf','-queryfile','query.tsq','-out','response.tsr']);
 assert.throws(()=>finalizeSpool(attached,readFileSync(join(dir,'response.tsr')),policy,ledger,head,spool,p,s,Date.now()),/SPOOL_CONFLICT/);
 assert.deepEqual(readFileSync(join(p,result.package_sha256+'.json')),readFileSync(join(s,result.package_sha256+'.json')));
});
test('public portal remains anonymous, G34 candidate and pipeline are isolated',()=>{
 for(const path of ['/verify-documents','/verify-license','/verify-institutional'])assert.equal(isProtectedPath(path),false);
 assert.equal(isProtectedPath('/super-admin-public-verification'),true);
 assert.equal(isProtectedPath('/super-admin-documentary-trust'),true);
 const admin=read('artifacts/tkd365pro/src/app/super-admin-documentary-trust/page.tsx');
 assert.match(admin,/useSuperAdminGuard/);assert.match(admin,/phase393a_g34_approve_key/);assert.match(admin,/phase393a_g34_prepare_event/);assert.doesNotMatch(admin,/localStorage|sessionStorage/);
 assert.match(read('artifacts/tkd365pro/src/components/PublicDocumentPortal.tsx'),/credentials:'omit'/);
 const sql=read('scripts/schema/phase393a-g34-trust-chain-candidate.sql');
 assert.match(sql,/tkd365_g34_attestor NOLOGIN NOINHERIT NOBYPASSRLS/);
 assert.match(sql,/phase393a_history_immutable/);
 assert.match(sql,/pg_advisory_xact_lock\(365,340\)/);
 assert.match(read('scripts/schema/run-business-rehearsal.mjs'),/PHASE393A_G34_PROBES_PASSED/);
 assert.ok(qualityPlan('quick')[0].command.some(x=>x.includes('phase393a-g34-trust-chain')));
});

test('G36 independent full-day inventory: fallback backup, exact recovery, damage and revocation quarantine',async()=>{
 const {backupSnapshot,restoreSnapshot}=await import('../release/g36-recovery.mjs');
 const utc=t=>new Date(t).toISOString().replace('.000Z','Z');
 const until=Math.floor(Date.now()/3600000)*3600000,from=until-86400000,x=package1.anchor;
 const i={schema:'tkd365.g36.inventory.v1',id:randomUUID(),from:utc(from),until:utc(until),captured_at:utc(Math.floor(Date.now()/1000)*1000),ledger_head:head,expected_count:1,missing_eligible_hours:0,
  packages:[{hour:x.hour,package_sha256:x.package_sha256,manifest_sha256:x.manifest_sha256,key_id:x.key_id,receipt_count:x.receipt_count,eligibility:'eligible'}]};
 const raw=Buffer.from(JSON.stringify(i)),ip=digest(raw),l=Buffer.from(JSON.stringify(ledger)),p=join(dir,'g36-primary'),s=join(dir,'g36-secondary'),b=join(dir,'g36-backup'),r=join(dir,'g36-restored');
 mkdirSync(p);mkdirSync(s);const f=x.package_sha256+'.json';writeFileSync(join(p,f),'damaged');writeFileSync(join(s,f),package1.raw);
 const backup=backupSnapshot(raw,ip,rawPolicy,pin,l,head,p,s,b);
 assert.equal(JSON.parse(readFileSync(join(b,'manifest.json'))).packages[0].source,'secondary');
 const recover=(dest,ledgerBytes=l,tip=head,backupPin=backup.backup_sha256)=>restoreSnapshot(b,backupPin,ip,rawPolicy,pin,ledgerBytes,tip,dest,randomUUID());
 const result=recover(r),report=JSON.parse(result.report);assert.equal(report.qualified,true);assert.equal(report.verified_count,1);assert.equal(digest(result.report),result.report_sha256);assert.deepEqual(readFileSync(join(r,'verified',f)),package1.raw);
 assert.throws(()=>recover(r));assert.throws(()=>recover(join(dir,'g36-bad-pin'),l,head,'f'.repeat(64)),/INDEPENDENT_PIN/);
 const event=signedEvent(body(2,head,'revoke',first,null,'compromise')),revoked=appendEvent(ledger,policy,head,event);
 const q=join(dir,'g36-quarantine'),quarantine=JSON.parse(recover(q,Buffer.from(JSON.stringify(revoked.ledger)),revoked.head).report);
 assert.equal(quarantine.qualified,false);assert.equal(quarantine.quarantined_count,1);assert.deepEqual(readFileSync(join(q,'quarantine',f)),package1.raw);
 writeFileSync(join(b,'packages',f),'damaged');const damaged=JSON.parse(recover(join(dir,'g36-damaged')).report);assert.equal(damaged.failed_count,1);assert.equal(damaged.qualified,false);
});

test('G37 two independent witness signatures and genuine laboratory RFC3161 anchor chain',()=>{
 const ws=[key(),key(),key()],raw=Buffer.from(JSON.stringify({schema:'tkd365.g37.witness-policy.v1',witnesses:ws.map(({id,spki})=>({id,spki}))}));
 const wp=loadWitnessPolicy(raw,digest(raw),policy),s1='a'.repeat(64),s2='b'.repeat(64);
 const make=(seq,prior,subject,kind)=>JSON.stringify({schema:'tkd365.g37.anchor-body.v1',sequence:seq,previous_sha256:prior,subject_kind:kind,subject_id:randomUUID(),subject_sha256:subject,ledger_head:head});
 const one=make(1,ZERO,s1,'continuity_snapshot'),signatures1=ws.slice(0,2).map(w=>signAnchor(one,w.pem,wp,s1,ZERO,1));
 const firstAnchor=sealAnchor(one,signatures1,stamp(anchorTimestampBytes(one,signatures1,wp)),wp,policy,s1,ZERO,1);
 const two=make(2,firstAnchor.sha256,s2,'integrity_audit'),signatures2=ws.slice(1).map(w=>signAnchor(two,w.pem,wp,s2,firstAnchor.sha256,2));
 const secondAnchor=sealAnchor(two,signatures2,stamp(anchorTimestampBytes(two,signatures2,wp)),wp,policy,s2,firstAnchor.sha256,2);
 assert.equal(verifyAnchorChain([firstAnchor.raw,secondAnchor.raw],wp,policy,[s1,s2],secondAnchor.sha256).sequence,2);
 assert.throws(()=>verifyAnchorChain([firstAnchor.raw],wp,policy,[s1],secondAnchor.sha256),/ANCHOR_CHECKPOINT/);
 assert.throws(()=>verifyAnchor(secondAnchor.raw,wp,policy,s2,ZERO,2),/ANCHOR_PIN/);
 // The actual CLI consumes only fixture files; independent subject, head and policy pins are mandatory.
 const file=(name,content)=>{const path=join(dir,'g37-cli-'+name);writeFileSync(path,content,{mode:0o600});return path;};
 const bodyFile=file('body',one),witnessFile=file('witness-policy',raw),policyFile=file('trust-policy',rawPolicy),ledgerFile=file('ledger',JSON.stringify(ledger)),privateFile=file('private',ws[0].pem),anchorFile=file('anchor',firstAnchor.raw);
 const cli=new URL('../release/g37-witness.mjs',import.meta.url).pathname;
 const common=[bodyFile,s1,ZERO,'1',witnessFile,digest(raw),policyFile,pin,ledgerFile,head];
 const invoke=(mode,args)=>execFileSync(process.execPath,[cli,mode,...common,...args],{stdio:['ignore','pipe','pipe'],timeout:20000});
 assert.deepEqual(JSON.parse(invoke('sign',[privateFile])),signatures1[0]);
 assert.equal(JSON.parse(invoke('verify',[anchorFile,firstAnchor.sha256])).sha256,firstAnchor.sha256);
 assert.throws(()=>invoke('verify',[anchorFile,'f'.repeat(64)]));

 const altered=JSON.parse(firstAnchor.raw);altered.body+=' ';assert.throws(()=>verifyAnchor(Buffer.from(JSON.stringify(altered)),wp,policy,s1,ZERO,1),/WITNESS_SIGNATURE/);
});

test('G37 dual logical recoveries: exact independent copies and no false physical WORM qualification',()=>{
 const utc=t=>new Date(t).toISOString().replace('.000Z','Z');const until=Math.floor(Date.now()/3600000)*3600000,x=package1.anchor;
 const i={schema:'tkd365.g36.inventory.v1',id:randomUUID(),from:utc(until-86400000),until:utc(until),captured_at:utc(Math.floor(Date.now()/1000)*1000),ledger_head:head,expected_count:1,missing_eligible_hours:0,
  packages:[{hour:x.hour,package_sha256:x.package_sha256,manifest_sha256:x.manifest_sha256,key_id:x.key_id,receipt_count:x.receipt_count,eligibility:'eligible'}]};
 const raw=Buffer.from(JSON.stringify(i)),ip=digest(raw),l=Buffer.from(JSON.stringify(ledger)),p=join(dir,'g37-primary'),s=join(dir,'g37-secondary'),a=join(dir,'g37-backup-a'),b=join(dir,'g37-backup-b');
 mkdirSync(p);mkdirSync(s);const f=x.package_sha256+'.json';writeFileSync(join(p,f),package1.raw);writeFileSync(join(s,f),package1.raw);
 const ba=backupSnapshot(raw,ip,rawPolicy,pin,l,head,p,s,a),bb=backupSnapshot(raw,ip,rawPolicy,pin,l,head,s,p,b);
 const opts={backupA:a,backupB:b,backupPinA:ba.backup_sha256,backupPinB:bb.backup_sha256,inventoryPin:ip,policyRaw:rawPolicy,policyPin:pin,ledgerRaw:l,head,restoreA:join(dir,'g37-restored-a'),restoreB:join(dir,'g37-restored-b')};
 const result=qualifyLogicalPair(opts),proof=JSON.parse(result.evidence);
 assert.equal(proof.verified_count,2);assert.equal(proof.scope,'logical-isolation-only');assert.equal(proof.physical_worm,'not-qualified');assert.equal(proof.real_failover,'not-qualified');assert.equal(proof.publication,'blocked');assert.equal(digest(result.evidence),result.evidence_sha256);
 assert.deepEqual(readFileSync(join(opts.restoreA,'verified',f)),package1.raw);assert.deepEqual(readFileSync(join(opts.restoreB,'verified',f)),package1.raw);
 writeFileSync(join(b,'packages',f),'damaged');assert.throws(()=>qualifyLogicalPair({...opts,restoreA:join(dir,'g37-failure-a'),restoreB:join(dir,'g37-failure-b')}),/PAIR_NOT_QUALIFIED/);
});

test('G38 genuine witness lifecycle: initialize, rotate, revoke, historical retention and fail-closed signing',async()=>{
 const {loadGovernancePolicy,signLifecycle,lifecycleTimestampBytes,sealLifecycle,verifyLifecycle,signManagedAnchor,verifyManagedAnchor}=await import('../release/g38-qualification.mjs');
 const g=[key(),key(),key()],w1=[key(),key(),key()],w2=[key(),key(),key()],pub=({id,spki})=>({id,spki});
 const raw=Buffer.from(JSON.stringify({schema:'tkd365.g38.governance-policy.v1',roots:g.map(pub)})),gov=loadGovernancePolicy(raw,digest(raw),policy,[first.id,second.id]);
 const make=(seq,prior,action,ws,target=null)=>JSON.stringify({schema:'tkd365.g38.witness-event-body.v1',sequence:seq,previous_sha256:prior,request_id:randomUUID(),action,roster:ws.map(pub).sort((a,b)=>a.id<b.id?-1:1),target_id:target});
 const record=(b,prior,seq)=>{const ss=g.slice(0,2).map(k=>signLifecycle(b,k.pem,gov,digest(b),prior,seq));return sealLifecycle(b,ss,stamp(lifecycleTimestampBytes(b,ss,gov)),gov,policy,digest(b),prior,seq);};
 const initial=record(make(1,ZERO,'initialize',w1),ZERO,1);
 let state=verifyLifecycle([initial.raw],gov,policy,initial.sha256,[first.id,second.id]);
 const subject='c'.repeat(64),anchorBody=JSON.stringify({schema:'tkd365.g37.anchor-body.v1',sequence:1,previous_sha256:ZERO,subject_kind:'segmented_audit',subject_id:randomUUID(),subject_sha256:subject,ledger_head:head});
 const ss=w1.slice(0,2).map(w=>signManagedAnchor(anchorBody,w.pem,state,subject,ZERO,1)),wp={witnesses:w1.map(pub)};
 const a=sealAnchor(anchorBody,ss,stamp(anchorTimestampBytes(anchorBody,ss,wp)),wp,policy,subject,ZERO,1);
 assert.equal(verifyManagedAnchor(a.raw,state,policy,subject,ZERO,1,{current:true}).status,'eligible');
 await waitSecond();const rotation=record(make(2,initial.sha256,'rotate',w2),initial.sha256,2);
 state=verifyLifecycle([initial.raw,rotation.raw],gov,policy,rotation.sha256,[first.id,second.id]);
 assert.equal(verifyManagedAnchor(a.raw,state,policy,subject,ZERO,1).status,'eligible');
 assert.throws(()=>verifyManagedAnchor(a.raw,state,policy,subject,ZERO,1,{current:true}),/WITNESS_NOT_ACTIVE/);
 assert.throws(()=>signManagedAnchor(anchorBody,w1[0].pem,state,subject,ZERO,1),/WITNESS_NOT_ACTIVE/);
 const rev=record(make(3,rotation.sha256,'revoke',[],w1[0].id),rotation.sha256,3);
 state=verifyLifecycle([initial.raw,rotation.raw,rev.raw],gov,policy,rev.sha256,[first.id,second.id]);
 assert.equal(verifyManagedAnchor(a.raw,state,policy,subject,ZERO,1).status,'quarantined');
 assert.throws(()=>verifyLifecycle([initial.raw,rotation.raw],gov,policy,rev.sha256,[first.id,second.id]),/WITNESS_CHECKPOINT/);
 const reintroduce=record(make(4,rev.sha256,'rotate',w1),rev.sha256,4);
 assert.throws(()=>verifyLifecycle([initial.raw,rotation.raw,rev.raw,reintroduce.raw],gov,policy,reintroduce.sha256,[first.id,second.id]),/WITNESS_INDEPENDENCE/);
});
