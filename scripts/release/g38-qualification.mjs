// Offline G38 verification: exact independent pins, bounded segment chain, governance quorum and TSA.
// No network, private keys outside the operator's controlled filesystem, no deployment action.
import {createPrivateKey,createPublicKey,sign,verify} from 'node:crypto';
import {digest,publicIdentity,verifyTimestamp,timestampQuery,timestampProof,loadPolicy,verifyLedger,ZERO} from './g34-trust-chain.mjs';
import {readBoundedFile as read} from './g35-archive-job.mjs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {verifyAnchor,signAnchor} from './g37-witness.mjs';
const exact=(o,ks)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===ks.length&&ks.every(k=>Object.hasOwn(o,k));
const hash=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const uuid=s=>typeof s==='string'&&/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(s);
const revision=s=>typeof s==='string'&&/^[a-f0-9]{40}$/.test(s);
const integer=(n,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(n)&&n>=0&&n<=max;
const fail=code=>{throw Error(code);};
const bytes=v=>Buffer.from(JSON.stringify(v),'utf8');
const utc=s=>typeof s==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().replace('.000Z','Z')===s;
const minute=s=>utc(s)&&s.endsWith(':00Z');
const micro=s=>typeof s==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/.test(s)&&utc(s.replace(/\.\d{6}Z$/,'Z'));
function pinned(raw,pin,max=65536){if(!Buffer.isBuffer(raw)||raw.length>max||!hash(pin)||digest(raw)!==pin)fail('INDEPENDENT_PIN');return JSON.parse(raw);}
const snapshotFields=['archives','events','jobs','errors','archives_sha256','events_sha256','jobs_sha256'];
function snapshot(s){if(!exact(s,snapshotFields)||!integer(s.archives,120)||!integer(s.events,10000)||!integer(s.jobs,5000)||!integer(s.errors,s.archives+s.events+s.jobs)||!hash(s.archives_sha256)||!hash(s.events_sha256)||!hash(s.jobs_sha256))fail('SEGMENT_SNAPSHOT');return s;}
function sameSnapshot(a,b){snapshot(a);snapshot(b);return snapshotFields.every(k=>a[k]===b[k]);}
export function verifyCampaign(sealRaw,sealPin,parts,now=Date.now()){
 const c=pinned(sealRaw,sealPin);
 if(!exact(c,['schema','campaign_id','from','until','segment_count','archives','events','jobs','segment_tip','segment_root','sealed_at','scope','publication'])
 ||c.schema!=='tkd365.g38.campaign-seal.v1'||!uuid(c.campaign_id)||!minute(c.from)||!minute(c.until)||c.until<=c.from||Date.parse(c.until)-Date.parse(c.from)>31*86400000||!micro(c.sealed_at)||Date.parse(c.sealed_at)>now+5000||Date.parse(c.sealed_at)<Date.parse(c.until)||!integer(c.segment_count,5000)||c.segment_count===0||!integer(c.archives)||!integer(c.events)||!integer(c.jobs)||!hash(c.segment_tip)||!hash(c.segment_root)||c.scope!=='stored-digests-recording-time'||c.publication!=='blocked'||!Array.isArray(parts)||parts.length!==c.segment_count)fail('CAMPAIGN_SHAPE');
 let head=ZERO,from=c.from,na=0,ne=0,nj=0,latest='';const ids=new Set(),rechecks=new Set(),roots=[],checked=[];
 for(let i=0;i<parts.length;i++){
  const p=parts[i];if(!exact(p,['segmentRaw','segmentPin','recheckRaw','recheckPin']))fail('SEGMENT_PART');
  const s=pinned(p.segmentRaw,p.segmentPin),r=pinned(p.recheckRaw,p.recheckPin);
  if(!exact(s,['schema','id','campaign_id','sequence','from','until','previous_sha256','snapshot','captured_at'])||s.schema!=='tkd365.g38.segment.v1'||!uuid(s.id)||ids.has(s.id)||s.campaign_id!==c.campaign_id||s.sequence!==i+1||s.from!==from||!minute(s.until)||s.until<=from||s.until>c.until||Date.parse(s.until)-Date.parse(from)>86400000||s.previous_sha256!==head||!micro(s.captured_at)||Date.parse(s.captured_at)<Date.parse(s.until)||s.captured_at>c.sealed_at||snapshot(s.snapshot).errors!==0)fail('SEGMENT_CHAIN');
  if(!exact(r,['schema','id','segment_id','segment_sha256','snapshot','matches','checked_at'])||r.schema!=='tkd365.g38.recheck.v1'||!uuid(r.id)||rechecks.has(r.id)||r.segment_id!==s.id||r.segment_sha256!==p.segmentPin||r.matches!==true||!sameSnapshot(s.snapshot,r.snapshot)||!micro(r.checked_at)||r.checked_at<s.captured_at||r.checked_at>c.sealed_at||Date.parse(r.checked_at)<Date.parse(c.sealed_at)-86400000)fail('RECHECK_BINDING');
  ids.add(s.id);rechecks.add(r.id);latest=latest>s.captured_at?latest:s.captured_at;checked.push(r.checked_at);
  na+=s.snapshot.archives;ne+=s.snapshot.events;nj+=s.snapshot.jobs;roots.push(p.segmentPin+p.recheckPin);head=p.segmentPin;from=s.until;
 }
 if(checked.some(t=>t<latest)||from!==c.until||head!==c.segment_tip||digest(roots.join(''))!==c.segment_root||na!==c.archives||ne!==c.events||nj!==c.jobs||na+ne+nj===0)fail('CAMPAIGN_COVERAGE');
 return {campaign_id:c.campaign_id,segment_count:c.segment_count,archives:na,events:ne,jobs:nj,scope:c.scope,publication:'blocked',sha256:sealPin};
}
function decode(s,n){if(typeof s!=='string')fail('ENCODING');const b=Buffer.from(s,'base64');if(b.length!==n||b.toString('base64')!==s)fail('ENCODING');return b;}
function publicKey(r){if(!exact(r,['id','spki'])||!hash(r.id))fail('KEY_SHAPE');const k=createPublicKey({key:decode(r.spki,44),type:'spki',format:'der'});if(publicIdentity(k).id!==r.id)fail('KEY_ID');return k;}
export function loadGovernancePolicy(raw,pin,trustPolicy,archiveIds=[]){
 const p=pinned(raw,pin);
 if(!exact(p,['schema','roots'])||p.schema!=='tkd365.g38.governance-policy.v1'||!Array.isArray(p.roots)||p.roots.length!==3||!Array.isArray(trustPolicy?.roots)||!Array.isArray(archiveIds)||archiveIds.some(x=>!hash(x)))fail('GOVERNANCE_POLICY');
 const seen=new Set([...trustPolicy.roots.map(x=>x.id),...archiveIds]);for(const r of p.roots){publicKey(r);if(seen.has(r.id))fail('GOVERNANCE_INDEPENDENCE');seen.add(r.id);}
 return p;
}
function parseEventBody(body){
 if(typeof body!=='string'||Buffer.byteLength(body)>8192)fail('WITNESS_BODY');const b=JSON.parse(body);
 if(!exact(b,['schema','sequence','previous_sha256','request_id','action','roster','target_id'])||b.schema!=='tkd365.g38.witness-event-body.v1'||!Number.isSafeInteger(b.sequence)||b.sequence<1||!hash(b.previous_sha256)||!uuid(b.request_id)||!['initialize','rotate','revoke'].includes(b.action)||!Array.isArray(b.roster)||(b.sequence===1)!==(b.previous_sha256===ZERO))fail('WITNESS_BODY');
 if(b.action==='revoke'){if(b.roster.length!==0||!hash(b.target_id))fail('WITNESS_BODY');}
 else{if(b.roster.length!==3||b.target_id!==null)fail('WITNESS_BODY');let prior='';for(const r of b.roster){publicKey(r);if(r.id<=prior)fail('WITNESS_ROSTER');prior=r.id;}}
 return b;
}
const domain=(name,data)=>Buffer.concat([Buffer.from(name+'\0'),Buffer.isBuffer(data)?data:bytes(data)]);
const signBytes=body=>domain('TKD365-G38-GOVERNANCE-BODY-v1',Buffer.from(body,'utf8'));
function bodyPins(body,bodyPin,previous,seq){
 const b=parseEventBody(body);if(!hash(bodyPin)||digest(body)!==bodyPin||b.previous_sha256!==previous||b.sequence!==seq)fail('WITNESS_PIN');return b;
}
export function signLifecycle(body,keyPem,policy,bodyPin,previous,seq){
 bodyPins(body,bodyPin,previous,seq);const key=createPrivateKey(keyPem),id=publicIdentity(key).id;if(!policy.roots.some(r=>r.id===id))fail('GOVERNANCE_ROOT');
 return {key_id:id,signature:sign(null,signBytes(body),key).toString('base64')};
}
function normalized(body,signatures,policy){
 parseEventBody(body);if(!Array.isArray(signatures)||signatures.length!==2)fail('GOVERNANCE_QUORUM');
 const ids=new Set(),out=[];for(const s of signatures){if(!exact(s,['key_id','signature'])||ids.has(s.key_id))fail('GOVERNANCE_QUORUM');const r=policy.roots.find(x=>x.id===s.key_id);if(!r||!verify(null,signBytes(body),publicKey(r),decode(s.signature,64)))fail('GOVERNANCE_SIGNATURE');ids.add(s.key_id);out.push({key_id:s.key_id,signature:s.signature});}
 return out.sort((a,b)=>a.key_id<b.key_id?-1:a.key_id>b.key_id?1:0);
}
export function lifecycleTimestampBytes(body,signatures,policy){return domain('TKD365-G38-GOVERNANCE-TIMESTAMP-v1',{body,signatures:normalized(body,signatures,policy)});}
export function sealLifecycle(body,signatures,proof,policy,trustPolicy,bodyPin,previous,seq,now=Date.now()){
 bodyPins(body,bodyPin,previous,seq);const s=normalized(body,signatures,policy),trusted_at=verifyTimestamp(lifecycleTimestampBytes(body,s,policy),proof,trustPolicy,now);
 const raw=bytes({schema:'tkd365.g38.witness-event.v1',body,signatures:s,timestamp:{tsa_id:proof.tsa_id,query:proof.query,response:proof.response}});
 return {raw,sha256:digest(raw),trusted_at};
}
export function verifyLifecycle(records,policy,trustPolicy,expectedHead,archiveIds=[],now=Date.now()){
 if(!Array.isArray(records)||records.length>512||!hash(expectedHead)||!Array.isArray(archiveIds)||archiveIds.some(x=>!hash(x)))fail('LIFECYCLE_BOUND');
 const prohibited=new Set([...policy.roots.map(r=>r.id),...trustPolicy.roots.map(r=>r.id),...archiveIds]),keys=new Map(),cohorts=[],requests=new Set();
 let head=ZERO,last=null;
 for(let i=0;i<records.length;i++){
  const raw=records[i];if(!Buffer.isBuffer(raw)||raw.length>262144)fail('EVENT_BOUND');const e=JSON.parse(raw);
  if(!exact(e,['schema','body','signatures','timestamp'])||e.schema!=='tkd365.g38.witness-event.v1')fail('EVENT_SHAPE');
  const b=parseEventBody(e.body),v=sealLifecycle(e.body,e.signatures,e.timestamp,policy,trustPolicy,digest(e.body),head,i+1,now);
  if(!raw.equals(v.raw)||requests.has(b.request_id)||(last!==null&&v.trusted_at<last))fail('LIFECYCLE_CHAIN');
  if(b.action==='initialize'||b.action==='rotate'){
   if((b.action==='initialize')!==(cohorts.length===0))fail('WITNESS_TRANSITION');
   for(const r of b.roster)if(prohibited.has(r.id)||keys.has(r.id))fail('WITNESS_INDEPENDENCE');
   if(cohorts.length){const prior=cohorts.at(-1);prior.until=v.trusted_at;for(const r of prior.roster)if(keys.get(r.id).state==='active')keys.get(r.id).state='retired';}
   const cohort={roster:b.roster,from:v.trusted_at,until:null};cohorts.push(cohort);
   for(const r of b.roster)keys.set(r.id,{cohort,state:'active'});
  }else{const k=keys.get(b.target_id);if(!k||k.state==='revoked')fail('WITNESS_TRANSITION');k.state='revoked';k.revoked_at=v.trusted_at;}
  head=v.sha256;last=v.trusted_at;requests.add(b.request_id);
 }
 if(head!==expectedHead)fail('WITNESS_CHECKPOINT');return {head,sequence:records.length,cohorts,keys,last_at:last};
}
export function validateProposedTransition(body,state,policy,trustPolicy,archiveIds=[]){
 const b=bodyPins(body,digest(body),state.head,state.sequence+1);
 const prohibited=new Set([...policy.roots.map(r=>r.id),...trustPolicy.roots.map(r=>r.id),...archiveIds]);
 if(b.action==='revoke'){const k=state.keys.get(b.target_id);if(!k||k.state==='revoked')fail('WITNESS_TRANSITION');}
 else{
  if((b.action==='initialize')!==(state.cohorts.length===0))fail('WITNESS_TRANSITION');
  for(const r of b.roster)if(prohibited.has(r.id)||state.keys.has(r.id))fail('WITNESS_INDEPENDENCE');
 }
 return b;
}
export function signManagedAnchor(body,keyPem,state,subjectPin,previous,seq){
 const key=createPrivateKey(keyPem),id=publicIdentity(key).id,k=state.keys.get(id),latest=state.cohorts.at(-1);
 if(!latest||!k||k.state!=='active'||k.cohort!==latest||latest.roster.filter(r=>state.keys.get(r.id).state==='active').length<2)fail('WITNESS_NOT_ACTIVE');
 return signAnchor(body,keyPem,{witnesses:latest.roster},subjectPin,previous,seq);
}
export function verifyManagedAnchor(raw,state,trustPolicy,subjectPin,previous,seq,{current=false,now=Date.now()}={}){
 if(!Buffer.isBuffer(raw)||raw.length>262144)fail('ANCHOR_BOUND');const e=JSON.parse(raw);
 if(!Array.isArray(e.signatures)||e.signatures.length!==2)fail('WITNESS_QUORUM');
 const a=state.keys.get(e.signatures[0]?.key_id),b=state.keys.get(e.signatures[1]?.key_id);
 if(!a||!b||a.cohort!==b.cohort)fail('WITNESS_UNQUALIFIED');
 const cohort=a.cohort,v=verifyAnchor(raw,{witnesses:cohort.roster},trustPolicy,subjectPin,previous,seq,now);
 if(v.trusted_at<cohort.from||(cohort.until!==null&&v.trusted_at>=cohort.until))fail('WITNESS_TIME_WINDOW');
 if(a.state==='revoked'||b.state==='revoked')return {sha256:v.sha256,trusted_at:v.trusted_at,status:'quarantined'};
 if(current&&(a.state!=='active'||b.state!=='active'||cohort!==state.cohorts.at(-1)))fail('WITNESS_NOT_ACTIVE');
 return {sha256:v.sha256,trusted_at:v.trusted_at,status:'eligible'};
}
// Validates a structured external-evidence intake contract, not the physical sites or legal certification.
const criteria={
 physical_worm:['retention_lock','overwrite_denied','delete_denied','independent_restore','retention_audit'],
 physical_multisite:['separate_sites','site_loss','network_loss','restore_integrity','rpo_rto_measurement','independent_observer'],
 ci_sql:['disposable_postgresql','rls','rollback','independent_ci'],
 build_browser:['typescript','build','browser','anonymous_access'],
 load:['representative_volume','latency','failure_recovery'],
 security_review:['independent_reviewer','key_custody','incident_controls'],
 data_protection:['data_minimization','access_controls','retention_review']
};
export function validateQualificationEvidence(raw,pin,expectedRevision){
 const e=pinned(raw,pin);
 if(!exact(e,['schema','revision','kind','scope','assessor_sha256','checks','site_ids','measured_at'])||e.schema!=='tkd365.g38.external-evidence.v1'||!revision(e.revision)||e.revision!==expectedRevision||!Object.hasOwn(criteria,e.kind)||!['laboratory','external_attestation'].includes(e.scope)||!hash(e.assessor_sha256)||!utc(e.measured_at)||!Array.isArray(e.checks)||e.checks.length!==criteria[e.kind].length||!Array.isArray(e.site_ids))fail('EVIDENCE_SHAPE');
 if(e.kind==='physical_multisite'){if(e.site_ids.length!==2||e.site_ids.some(x=>!hash(x))||e.site_ids[0]===e.site_ids[1])fail('SITE_INDEPENDENCE');}
 else if(e.site_ids.length!==0)fail('EVIDENCE_SITE_SCOPE');
 const seen=new Set();let passed=true;
 for(const c of e.checks){if(!exact(c,['criterion','verdict','proof_sha256'])||!criteria[e.kind].includes(c.criterion)||seen.has(c.criterion)||!['passed','failed'].includes(c.verdict)||!hash(c.proof_sha256))fail('EVIDENCE_CHECK');seen.add(c.criterion);passed&&=c.verdict==='passed';}
 return {kind:e.kind,scope:e.scope,verdict:passed?'passed':'failed',revision:e.revision,evidence_sha256:pin,assessor_sha256:e.assessor_sha256,physical_claims:'subject_to_independent_validation',publication:'blocked'};
}

// CLI: paths point to private, independently selected files. No write except exact stdout.
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  const [mode,...args]=process.argv.slice(2);
  if(mode==='campaign'&&args.length===3){
   const [sealFile,sealPin,indexFile]=args,idx=JSON.parse(read(indexFile,4*1024*1024));
   if(!Array.isArray(idx)||idx.length>5000)fail('CAMPAIGN_INDEX');let total=0;
   const parts=idx.map(x=>{if(!exact(x,['segmentFile','segmentPin','recheckFile','recheckPin']))fail('CAMPAIGN_INDEX');const segmentRaw=read(x.segmentFile,65536),recheckRaw=read(x.recheckFile,65536);total+=segmentRaw.length+recheckRaw.length;if(total>32*1024*1024)fail('CAMPAIGN_MEMORY_BOUND');return {segmentRaw,segmentPin:x.segmentPin,recheckRaw,recheckPin:x.recheckPin};});
   process.stdout.write(bytes(verifyCampaign(read(sealFile,65536),sealPin,parts)));
  }else if(mode==='evidence'&&args.length===3){const [file,pin,rev]=args;process.stdout.write(bytes(validateQualificationEvidence(read(file,65536),pin,rev)));}
  else{
   const [govFile,govPin,trustFile,trustPin,ledgerFile,ledgerHead,recordsIndex,witnessHead,...extra]=args;
   const trust=loadPolicy(read(trustFile,256*1024),trustPin),g34=verifyLedger(JSON.parse(read(ledgerFile,80*1024*1024)),trust,ledgerHead),archiveIds=[...g34.keys.keys()];
   const governance=loadGovernancePolicy(read(govFile,65536),govPin,trust,archiveIds),index=JSON.parse(read(recordsIndex,128*1024));
   if(!Array.isArray(index)||index.length>512||index.some(x=>typeof x!=='string'))fail('WITNESS_INDEX');
   const records=index.map(x=>read(x,262144)),state=verifyLifecycle(records,governance,trust,witnessHead,archiveIds);
   if(mode==='ledger'&&extra.length===0)process.stdout.write(bytes({head:state.head,sequence:state.sequence,active:[...state.keys.values()].filter(k=>k.state==='active').length}));
   else if(mode==='verify-anchor'&&extra.length===5){const [file,anchorPin,subjectPin,prior,seq]=extra,raw=read(file,262144);if(digest(raw)!==anchorPin)fail('ANCHOR_PIN');process.stdout.write(bytes(verifyManagedAnchor(raw,state,trust,subjectPin,prior,Number(seq))));}
   else if(['sign','query','seal'].includes(mode)){
    const [bodyFile,bodyPin,...rest]=extra,body=read(bodyFile,8192).toString('utf8');bodyPins(body,bodyPin,state.head,state.sequence+1);validateProposedTransition(body,state,governance,trust,archiveIds);
    if(mode==='sign'&&rest.length===1)process.stdout.write(bytes(signLifecycle(body,read(rest[0],65536),governance,bodyPin,state.head,state.sequence+1)));
    else if(mode==='query'&&rest.length===3){const [sa,sb,tsa]=rest,ss=[JSON.parse(read(sa,4096)),JSON.parse(read(sb,4096))];process.stdout.write(timestampQuery(lifecycleTimestampBytes(body,ss,governance),trust,tsa));}
    else if(mode==='seal'&&rest.length===5){const [sa,sb,tsa,q,r]=rest,ss=[JSON.parse(read(sa,4096)),JSON.parse(read(sb,4096))];const v=sealLifecycle(body,ss,timestampProof(read(q,65536),read(r,65536),tsa),governance,trust,bodyPin,state.head,state.sequence+1);
     verifyLifecycle([...records,v.raw],governance,trust,v.sha256,archiveIds);process.stdout.write(v.raw);
    }else fail('USAGE');
   }else fail('USAGE');
  }
 }catch{console.error('G38 candidate verification failed; no release authorized.');process.exitCode=1;}
}
