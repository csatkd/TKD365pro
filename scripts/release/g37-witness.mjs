// Offline detached witness: independent policy, exact SQL body, quorum, RFC3161 and independent chain head.
import {createPrivateKey,createPublicKey,sign,verify,randomUUID} from 'node:crypto';
import {realpathSync,statSync} from 'node:fs';
import {resolve,dirname,basename,join,sep} from 'node:path';
import {digest,publicIdentity,verifyTimestamp,timestampQuery,timestampProof,loadPolicy,verifyLedger,ZERO} from './g34-trust-chain.mjs';
import {readBoundedFile as read} from './g35-archive-job.mjs';
import {fileURLToPath} from 'node:url';
import {restoreSnapshot} from './g36-recovery.mjs';
const exact=(v,ks)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===ks.length&&ks.every(k=>Object.hasOwn(v,k));
const hash=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const uuid=s=>typeof s==='string'&&/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(s);
const fail=code=>{throw Error(code);};
const bytes=v=>Buffer.from(JSON.stringify(v),'utf8');
const kinds=['integrity_audit','continuity_snapshot','logical_recovery_pair','segmented_audit','institutional_dossier'];
const domain=(name,data)=>Buffer.concat([Buffer.from(name+'\0'),Buffer.isBuffer(data)?data:bytes(data)]);
function decode(s,n){if(typeof s!=='string')fail('ENCODING');const b=Buffer.from(s,'base64');if(b.length!==n||b.toString('base64')!==s)fail('ENCODING');return b;}
function publicKey(r){const key=createPublicKey({key:decode(r.spki,44),type:'spki',format:'der'});if(publicIdentity(key).id!==r.id)fail('WITNESS_KEY');return key;}
export function loadWitnessPolicy(raw,pin,trustPolicy,archiveKeyIds=[]){
 if(!Buffer.isBuffer(raw)||raw.length>65536||!hash(pin)||digest(raw)!==pin)fail('WITNESS_PIN');
 const p=JSON.parse(raw);
 if(!exact(p,['schema','witnesses'])||p.schema!=='tkd365.g37.witness-policy.v1'||!Array.isArray(p.witnesses)||p.witnesses.length!==3||!Array.isArray(trustPolicy?.roots))fail('WITNESS_POLICY');
 if(!Array.isArray(archiveKeyIds)||archiveKeyIds.some(x=>!hash(x)))fail('ARCHIVE_KEY_IDS');
 const ids=new Set([...trustPolicy.roots.map(r=>r.id),...archiveKeyIds]);
 for(const r of p.witnesses){if(!exact(r,['id','spki'])||!hash(r.id)||ids.has(r.id))fail('INDEPENDENT_WITNESS');publicKey(r);ids.add(r.id);}
 return p;
}
export function parseAnchorBody(body){
 if(typeof body!=='string'||Buffer.byteLength(body)>8192)fail('ANCHOR_BODY');
 const b=JSON.parse(body);
 if(!exact(b,['schema','sequence','previous_sha256','subject_kind','subject_id','subject_sha256','ledger_head'])||b.schema!=='tkd365.g37.anchor-body.v1'||!Number.isSafeInteger(b.sequence)||b.sequence<1||!hash(b.previous_sha256)||!hash(b.subject_sha256)||!hash(b.ledger_head)||!kinds.includes(b.subject_kind)||!uuid(b.subject_id)||(b.sequence===1)!==(b.previous_sha256===ZERO))fail('ANCHOR_BODY');
 return b;
}
const signBytes=body=>domain('TKD365-G37-WITNESS-BODY-v1',Buffer.from(body,'utf8'));
export function signAnchor(body,keyPem,policy,expectedSubjectSha,expectedPrevious,expectedSequence){
 const b=parseAnchorBody(body);
 if(b.subject_sha256!==expectedSubjectSha||b.previous_sha256!==expectedPrevious||b.sequence!==expectedSequence)fail('ANCHOR_PIN');
 const key=createPrivateKey(keyPem),id=publicIdentity(key).id;
 if(!policy.witnesses.some(r=>r.id===id))fail('WITNESS_NOT_PINNED');
 return {key_id:id,signature:sign(null,signBytes(body),key).toString('base64')};
}
function normalized(body,signatures,policy){
 parseAnchorBody(body);
 if(!Array.isArray(signatures)||signatures.length!==2)fail('WITNESS_QUORUM');
 const result=[],ids=new Set();
 for(const s of signatures){
  if(!exact(s,['key_id','signature'])||ids.has(s.key_id))fail('WITNESS_QUORUM');
  const r=policy.witnesses.find(r=>r.id===s.key_id);
  if(!r||!verify(null,signBytes(body),publicKey(r),decode(s.signature,64)))fail('WITNESS_SIGNATURE');
  ids.add(s.key_id);result.push({key_id:s.key_id,signature:s.signature});
 }return result.sort((a,b)=>a.key_id<b.key_id?-1:a.key_id>b.key_id?1:0);
}
export function anchorTimestampBytes(body,signatures,policy){return domain('TKD365-G37-WITNESS-TIMESTAMP-v1',{body,signatures:normalized(body,signatures,policy)});}
export function sealAnchor(body,signatures,timestamp,witnessPolicy,trustPolicy,expectedSubjectSha,expectedPrevious,expectedSequence,now=Date.now()){
 const b=parseAnchorBody(body);
 if(b.subject_sha256!==expectedSubjectSha||b.previous_sha256!==expectedPrevious||b.sequence!==expectedSequence)fail('ANCHOR_PIN');
 const s=normalized(body,signatures,witnessPolicy),trusted_at=verifyTimestamp(anchorTimestampBytes(body,s,witnessPolicy),timestamp,trustPolicy,now);
 const raw=bytes({schema:'tkd365.g37.anchor.v1',body,signatures:s,timestamp:{tsa_id:timestamp.tsa_id,query:timestamp.query,response:timestamp.response}});
 return {raw,sha256:digest(raw),trusted_at};
}
export function verifyAnchor(raw,witnessPolicy,trustPolicy,expectedSubjectSha,expectedPrevious,expectedSequence,now=Date.now()){
 if(!Buffer.isBuffer(raw)||raw.length>262144)fail('ANCHOR_BOUND');
 const e=JSON.parse(raw);
 if(!exact(e,['schema','body','signatures','timestamp'])||e.schema!=='tkd365.g37.anchor.v1')fail('ANCHOR_SHAPE');
 const result=sealAnchor(e.body,e.signatures,e.timestamp,witnessPolicy,trustPolicy,expectedSubjectSha,expectedPrevious,expectedSequence,now);
 if(!raw.equals(result.raw))fail('ANCHOR_ENCODING');
 return {...result,body:parseAnchorBody(e.body)};
}
export function verifyAnchorChain(records,witnessPolicy,trustPolicy,subjectPins,expectedHead,now=Date.now()){
 if(!Array.isArray(records)||records.length>512||!Array.isArray(subjectPins)||subjectPins.length!==records.length||!hash(expectedHead))fail('CHAIN_BOUND');
 let head=ZERO,last=null;const seen=new Set();
 for(let i=0;i<records.length;i++){
  const x=verifyAnchor(records[i],witnessPolicy,trustPolicy,subjectPins[i],head,i+1,now),subject=x.body.subject_kind+':'+x.body.subject_id;
  if(seen.has(subject)||(last!==null&&x.trusted_at<last))fail('ANCHOR_CHAIN');
  seen.add(subject);head=x.sha256;last=x.trusted_at;
 }
 if(head!==expectedHead)fail('ANCHOR_CHECKPOINT');
 return {head,sequence:records.length,last_at:last};
}
const within=(x,y)=>x===y||x.startsWith(y+sep);
const realDir=p=>{const r=realpathSync(p);if(!statSync(r).isDirectory())fail('DIRECTORY');return r;};
// Two distinct local custody trees, no assertion that paths correspond to physically separate datacentres.
export function qualifyLogicalPair({backupA,backupB,backupPinA,backupPinB,inventoryPin,policyRaw,policyPin,ledgerRaw,head,restoreA,restoreB,runA=randomUUID(),runB=randomUUID(),now=Date.now()}){
 const a=realDir(backupA),b=realDir(backupB),r=join(realDir(dirname(resolve(restoreA))),basename(restoreA)),s=join(realDir(dirname(resolve(restoreB))),basename(restoreB));
 const paths=[a,b,r,s];for(let i=0;i<paths.length;i++)for(let j=i+1;j<paths.length;j++)if(within(paths[i],paths[j])||within(paths[j],paths[i]))fail('SITE_ISOLATION');
 if(!uuid(runA)||!uuid(runB)||runA===runB)fail('DISTINCT_RUNS');
 const first=restoreSnapshot(a,backupPinA,inventoryPin,policyRaw,policyPin,ledgerRaw,head,r,runA,now);
 const second=restoreSnapshot(b,backupPinB,inventoryPin,policyRaw,policyPin,ledgerRaw,head,s,runB,now);
 const x=JSON.parse(first.report),y=JSON.parse(second.report);
 if(!x.qualified||!y.qualified||x.inventory_sha256!==y.inventory_sha256||x.expected_count!==y.expected_count||x.ledger_head!==y.ledger_head)fail('PAIR_NOT_QUALIFIED');
 const evidence=bytes({schema:'tkd365.g37.logical-pair-evidence.v1',scope:'logical-isolation-only',inventory_sha256:inventoryPin,ledger_head:head,policy_sha256:policyPin,run_a:runA,run_b:runB,report_a:first.report_sha256,report_b:second.report_sha256,expected_count:x.expected_count,verified_count:x.verified_count+y.verified_count,duration_ms_a:x.duration_ms,duration_ms_b:y.duration_ms,physical_worm:'not-qualified',real_failover:'not-qualified',publication:'blocked'});
 return {evidence,evidence_sha256:digest(evidence),reportA:first.report,reportB:second.report};
}

// File-oriented CLI: stdout is the exact signature, query, envelope or minimal verification result.
// Every mode verifies a separately pinned G34 trust policy and ledger, then rejects all existing archive keys as witnesses.
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  const [mode,...args]=process.argv.slice(2);
  if(mode==='pair'&&args.length===1){
   const c=JSON.parse(read(args[0],65536));
   if(!exact(c,['backupA','backupB','backupPinA','backupPinB','inventoryPin','policyFile','policyPin','ledgerFile','head','restoreA','restoreB','runA','runB']))fail('PAIR_CONFIG');
   const {policyFile,ledgerFile,...rest}=c;
   const p=qualifyLogicalPair({...rest,policyRaw:read(policyFile,256*1024),ledgerRaw:read(ledgerFile,80*1024*1024)});
   process.stdout.write(p.evidence);
  }else{
   const [bodyFile,subjectPin,previous,seq,witnessFile,witnessPin,trustFile,trustPin,ledgerFile,ledgerHead,...extra]=args;
   const body=read(bodyFile,8192).toString('utf8'),b=parseAnchorBody(body),sequence=Number(seq);
   if(b.subject_sha256!==subjectPin||b.previous_sha256!==previous||b.sequence!==sequence||b.ledger_head!==ledgerHead)fail('ANCHOR_PIN');
   const trust=loadPolicy(read(trustFile,256*1024),trustPin),ledger=JSON.parse(read(ledgerFile,80*1024*1024)),state=verifyLedger(ledger,trust,ledgerHead);
   const wp=loadWitnessPolicy(read(witnessFile,65536),witnessPin,trust,[...state.keys.keys()]);
   if(mode==='sign'&&extra.length===1)process.stdout.write(bytes(signAnchor(body,read(extra[0],65536),wp,subjectPin,previous,sequence)));
   else if(mode==='query'&&extra.length===3){const [sa,sb,tsa]=extra,s=[JSON.parse(read(sa,4096)),JSON.parse(read(sb,4096))];process.stdout.write(timestampQuery(anchorTimestampBytes(body,s,wp),trust,tsa));}
   else if(mode==='seal'&&extra.length===5){const [sa,sb,tsa,q,r]=extra,s=[JSON.parse(read(sa,4096)),JSON.parse(read(sb,4096))];process.stdout.write(sealAnchor(body,s,timestampProof(read(q,65536),read(r,65536),tsa),wp,trust,subjectPin,previous,sequence).raw);}
   else if(mode==='verify'&&extra.length===2){const [file,anchorPin]=extra,raw=read(file,262144);if(digest(raw)!==anchorPin)fail('ANCHOR_CHECKPOINT');
    const result=verifyAnchor(raw,wp,trust,subjectPin,previous,sequence);
    if(JSON.parse(raw).body!==body)fail('ANCHOR_BODY');
    process.stdout.write(bytes({sha256:result.sha256,trusted_at:result.trusted_at,sequence:result.body.sequence}));
   }else fail('USAGE');
  }
 }catch{console.error('G37 verification failed; no qualification or release is authorized.');process.exitCode=1;}
}
