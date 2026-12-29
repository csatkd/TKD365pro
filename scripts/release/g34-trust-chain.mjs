// G34: independent, offline archive trust. No network call or real secret included.
import {createHash,createPrivateKey,createPublicKey,sign,verify,X509Certificate} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,readSync,rmSync,openSync,closeSync,fstatSync,fsyncSync,realpathSync,statSync,constants} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {validateManifest,verifyArchive} from './g33-receipt-archive.mjs';

export const ZERO='0'.repeat(64);
export const digest=b=>createHash('sha256').update(b).digest('hex');
const HEX=/^[0-9a-f]{64}$/,UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MAX_PACKAGE=20*1024*1024,MAX_TOKEN=64*1024,MAX_EVENTS=512,MAX_LEDGER=80*1024*1024;
const exact=(o,ks)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===ks.length&&ks.every(k=>Object.hasOwn(o,k));
const hash=s=>typeof s==='string'&&HEX.test(s);
const fail=code=>{throw Error(code);};
const bytes=v=>Buffer.from(JSON.stringify(v),'utf8');
const domain=(d,v)=>Buffer.concat([Buffer.from(d+'\0'),bytes(v)]);
const utc=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString()===s.replace('Z','.000Z');
const seconds=d=>new Date(d).toISOString().replace(/\.\d{3}Z$/,'Z');
const b64=(s,max=MAX_TOKEN)=>{if(typeof s!=='string'||s.length>Math.ceil(max/3)*4||!/^[A-Za-z0-9+/]+={0,2}$/.test(s))fail('ENCODING');const b=Buffer.from(s,'base64');if(!b.length||b.length>max||b.toString('base64')!==s)fail('ENCODING');return b;};
function keyFromSpki(spki){
 const der=b64(spki,44);
 if(der.length!==44||der.subarray(0,12).toString('hex')!=='302a300506032b6570032100')fail('ED25519_SPKI');
 const k=createPublicKey({key:der,type:'spki',format:'der'});
 if(k.asymmetricKeyType!=='ed25519')fail('ED25519_SPKI');return k;
}
export function publicIdentity(key){
 const k=key.type==='public'?key:createPublicKey(key);
 if(k.asymmetricKeyType!=='ed25519')fail('ED25519_KEY');
 const der=k.export({type:'spki',format:'der'});return {id:digest(der),spki:der.toString('base64')};
}
function pemCertificate(pem){
 if(typeof pem!=='string'||pem.length>20000||(pem.match(/-----BEGIN CERTIFICATE-----/g)||[]).length!==1||(pem.match(/-----END CERTIFICATE-----/g)||[]).length!==1||!/^\s*-----BEGIN CERTIFICATE-----[\s\S]+-----END CERTIFICATE-----\s*$/.test(pem))fail('CERTIFICATE');
 return new X509Certificate(pem);
}
// This entire policy and latest ledger head MUST be independently pinned outside the archive.
export function loadPolicy(raw,pin){
 if(!Buffer.isBuffer(raw)||raw.length>256*1024||!hash(pin)||digest(raw)!==pin)fail('POLICY_PIN');
 const p=JSON.parse(raw);
 if(!exact(p,['schema','roots','tsa'])||p.schema!=='tkd365.g34.policy.v1'||!Array.isArray(p.roots)||p.roots.length!==3||!Array.isArray(p.tsa)||p.tsa.length<1||p.tsa.length>8)fail('POLICY_SHAPE');
 const roots=new Set(),tsa=new Set();
 for(const r of p.roots){
  if(!exact(r,['id','spki'])||!hash(r.id)||publicIdentity(keyFromSpki(r.spki)).id!==r.id||roots.has(r.id))fail('POLICY_ROOT');
  roots.add(r.id);
 }
 for(const t of p.tsa){
  if(!exact(t,['id','ca_pem','ca_sha256','oid','status'])||!hash(t.id)||!hash(t.ca_sha256)||digest(Buffer.from(t.ca_pem??''))!==t.ca_sha256||
   typeof t.oid!=='string'||t.oid.length>128||!/^\d+(\.\d+)+$/.test(t.oid)||!['trusted','revoked'].includes(t.status)||tsa.has(t.id))fail('POLICY_TSA');
  if(!pemCertificate(t.ca_pem).ca)fail('POLICY_CA');tsa.add(t.id);
 }
 return p;
}
function temp(run){
 const dir=mkdtempSync(join(tmpdir(),'tkd365-g34-'));try{return run(dir);}finally{rmSync(dir,{recursive:true,force:true});}
}
function ssl(args,dir){
 // Fixed trusted Linux binary; no inherited OPENSSL_CONF, proxy or secret environment.
 return execFileSync('/usr/bin/openssl',args,{cwd:dir,env:{PATH:'/usr/bin:/bin',HOME:dir,LANG:'C',LC_ALL:'C',TZ:'UTC'},timeout:15000,maxBuffer:1024*1024,stdio:['ignore','pipe','pipe']});
}
function tsaProfile(policy,tsaId){
 const t=policy.tsa.find(x=>x.id===tsaId);if(!t||t.status!=='trusted')fail('TSA_UNTRUSTED');return t;
}
export function timestampQuery(data,policy,tsaId){
 const t=tsaProfile(policy,tsaId);
 return temp(dir=>{writeFileSync(join(dir,'data'),data,{mode:0o600});
  return ssl(['ts','-query','-sha256','-cert','-tspolicy',t.oid,'-data','data'],dir);
 });
}
export function timestampProof(query,response,tsaId){
 if(!hash(tsaId)||!Buffer.isBuffer(query)||!Buffer.isBuffer(response)||query.length>MAX_TOKEN||response.length>MAX_TOKEN||!query.length||!response.length)fail('TIMESTAMP_SHAPE');
 return {tsa_id:tsaId,query:query.toString('base64'),response:response.toString('base64')};
}
function onlyLine(s,prefix){
 const lines=s.split(/\r?\n/).filter(l=>l.startsWith(prefix));
 if(lines.length!==1)fail('TIMESTAMP_PARSE');return lines[0].slice(prefix.length).trim();
}
// RFC 3161 token checks: exact signed data, fresh query nonce, pinned policy, CA and actual signer.
// Verification never requests network revocation information; the independently updated policy
// must explicitly remove/revoke compromised TSA certificates.
export function verifyTimestamp(data,proof,policy,now=Date.now()){
 if(!exact(proof,['tsa_id','query','response'])||!Number.isFinite(now))fail('TIMESTAMP_SHAPE');
 const t=tsaProfile(policy,proof.tsa_id),q=b64(proof.query),r=b64(proof.response);
 try{return temp(dir=>{
  for(const [name,buf] of [['data',data],['request.tsq',q],['response.tsr',r],['ca.pem',Buffer.from(t.ca_pem)]])writeFileSync(join(dir,name),buf,{mode:0o600});
  mkdirSync(join(dir,'empty-ca'),{mode:0o700});
  const query=ssl(['ts','-query','-in','request.tsq','-text'],dir).toString();
  const response=ssl(['ts','-reply','-in','response.tsr','-text'],dir).toString();
  const nonce=onlyLine(query,'Nonce:');
  if(!/^0x[0-9a-fA-F]+$/.test(nonce)||onlyLine(response,'Nonce:')!==nonce||
   onlyLine(query,'Hash Algorithm:')!=='sha256'||onlyLine(response,'Hash Algorithm:')!=='sha256'||
   onlyLine(query,'Policy OID:')!==t.oid||onlyLine(response,'Policy OID:')!==t.oid||onlyLine(response,'Status:')!=='Granted.')fail('TIMESTAMP_POLICY');
  const gen=onlyLine(response,'Time stamp:');
  if(!/^[A-Za-z]{3} +\d{1,2} \d{2}:\d{2}:\d{2}(?:\.0+)? \d{4} GMT$/.test(gen))fail('TIMESTAMP_TIME');
  const at=Date.parse(gen);if(!Number.isFinite(at)||at>now+5000)fail('TIMESTAMP_TIME');
  const validation=['-CAfile','ca.pem','-CApath','empty-ca','-attime',String(Math.floor(at/1000))];
  ssl(['ts','-verify','-in','response.tsr','-data','data',...validation],dir);
  ssl(['ts','-verify','-in','response.tsr','-queryfile','request.tsq',...validation],dir);
  ssl(['ts','-reply','-in','response.tsr','-token_out','-out','token.der'],dir);
  // Verify CMS and extract the actual signer (not merely any embedded certificate).
  ssl(['cms','-verify','-inform','DER','-in','token.der','-CAfile','ca.pem','-no-CApath','-no-CAstore','-purpose','timestampsign','-attime',String(Math.floor(at/1000)),'-signer','signer.pem','-out','tstinfo.der'],dir);
  const signer=pemCertificate(readFileSync(join(dir,'signer.pem'),'utf8'));
  if(digest(signer.raw)!==t.id)fail('TSA_SIGNER_PIN');
  return seconds(at);
 });}catch{fail('TIMESTAMP_VERIFICATION');}
}

const reasons={activate:['initial'],rotate:['scheduled_rotation'],retire:['end_of_use'],revoke:['compromise','administrative_revocation']};
function normalizedBody(b){
 const keys=['seq','previous','request_id','action','key_id','spki','predecessor','reason'];
 if(!exact(b,keys)||!Number.isSafeInteger(b.seq)||b.seq<1||b.seq>MAX_EVENTS||!hash(b.previous)||typeof b.request_id!=='string'||!UUID.test(b.request_id)||!hash(b.key_id)||!Object.hasOwn(reasons,b.action)||!reasons[b.action].includes(b.reason))fail('EVENT_BODY');
 if(['activate','rotate'].includes(b.action)){if(publicIdentity(keyFromSpki(b.spki)).id!==b.key_id)fail('KEY_FINGERPRINT');}
 else if(b.spki!==null)fail('EVENT_SPKI');
 if(b.action==='rotate'){if(!hash(b.predecessor)||b.predecessor===b.key_id)fail('EVENT_PREDECESSOR');}
 else if(b.predecessor!==null)fail('EVENT_PREDECESSOR');
 return Object.fromEntries(keys.map(k=>[k,b[k]]));
}
const eventSignBytes=b=>domain('TKD365-G34-ROOT-KEY-EVENT-v1',normalizedBody(b));
export function signEvent(body,privatePem,policy){
 const k=createPrivateKey(privatePem),id=publicIdentity(k).id;
 if(!policy.roots.some(r=>r.id===id))fail('ROOT_NOT_PINNED');
 return {root_id:id,signature:sign(null,eventSignBytes(body),k).toString('base64')};
}
function normalizedSignatures(body,signatures,policy){
 if(!Array.isArray(signatures)||signatures.length!==2)fail('ROOT_QUORUM');
 const seen=new Set();
 const out=signatures.map(s=>{
  if(!exact(s,['root_id','signature'])||seen.has(s.root_id))fail('ROOT_QUORUM');seen.add(s.root_id);
  const root=policy.roots.find(r=>r.id===s.root_id);if(!root)fail('ROOT_UNTRUSTED');
  const sig=b64(s.signature,64);
  if(sig.length!==64||!verify(null,eventSignBytes(body),keyFromSpki(root.spki),sig))fail('ROOT_SIGNATURE');
  return {root_id:s.root_id,signature:s.signature};
 });
 return out.sort((a,b)=>a.root_id<b.root_id?-1:1);
}
export function eventTimestampBytes(body,signatures,policy){
 const b=normalizedBody(body);return domain('TKD365-G34-TIMESTAMP-KEY-EVENT-v1',{body:b,signatures:normalizedSignatures(b,signatures,policy)});
}
export function eventRecord(body,signatures,proof,policy){
 const b=normalizedBody(body);return {schema:'tkd365.g34.key-event.v1',body:b,signatures:normalizedSignatures(b,signatures,policy),timestamp:proof};
}
function normalizeEvent(e,policy){
 if(!exact(e,['schema','body','signatures','timestamp'])||e.schema!=='tkd365.g34.key-event.v1'||!exact(e.timestamp,['tsa_id','query','response']))fail('EVENT_SHAPE');
 const record=eventRecord(e.body,e.signatures,{tsa_id:e.timestamp.tsa_id,query:e.timestamp.query,response:e.timestamp.response},policy);
 return record;
}
export function verifyLedger(ledger,policy,expectedHead,now=Date.now()){
 if(!exact(ledger,['schema','events'])||ledger.schema!=='tkd365.g34.key-ledger.v1'||!Array.isArray(ledger.events)||ledger.events.length>MAX_EVENTS||!hash(expectedHead))fail('LEDGER_SHAPE');
 let head=ZERO,last=null,active=null;const keys=new Map(),requests=new Set(),events=[];
 for(const item of ledger.events){
  const e=normalizeEvent(item,policy),b=e.body;
  if(b.seq!==events.length+1||b.previous!==head||requests.has(b.request_id))fail('LEDGER_CHAIN');
  const at=verifyTimestamp(eventTimestampBytes(b,e.signatures,policy),e.timestamp,policy,now);
  if(last!==null&&at<last)fail('LEDGER_TIME');
  const old=keys.get(b.key_id);
  if(b.action==='activate'||b.action==='rotate'){
   if(old||policy.roots.some(r=>r.id===b.key_id)||((b.action==='activate')?active!==null:active!==b.predecessor))fail('KEY_TRANSITION');
   if(b.action==='rotate'){const prior=keys.get(active);prior.state='retired';prior.retired_at=at;}
   keys.set(b.key_id,{spki:b.spki,state:'active',activated_at:at,retired_at:null,revoked_at:null});active=b.key_id;
  }else if(b.action==='retire'){
   if(!old||old.state!=='active'||active!==b.key_id)fail('KEY_TRANSITION');
   old.state='retired';old.retired_at=at;active=null;
  }else{
   if(!old||!['active','retired'].includes(old.state))fail('KEY_TRANSITION');
   old.state='revoked';old.revoked_at=at;if(active===b.key_id)active=null;
  }
  head=digest(bytes(e));requests.add(b.request_id);last=at;events.push(e);
 }
 if(head!==expectedHead)fail('LEDGER_CHECKPOINT');
 return {head,sequence:events.length,active,keys,last_at:last,events};
}
export function appendEvent(ledger,policy,previousHead,event,now=Date.now()){
 verifyLedger(ledger,policy,previousHead,now);
 const e=normalizeEvent(event,policy),head=digest(bytes(e));
 const next={schema:'tkd365.g34.key-ledger.v1',events:[...ledger.events,e]};
 const state=verifyLedger(next,policy,head,now);
 return {ledger:next,head,sequence:state.sequence,trusted_at:state.last_at,event_text:bytes(e).toString('utf8')};
}
function signedBytes(e){
 if(!exact(e,['schema','manifest','sha256','key_id','signature'])||e.schema!=='tkd365.g33.signed-archive.v1')fail('ARCHIVE_SHAPE');
 return domain('TKD365-G34-TIMESTAMP-ARCHIVE-v1',{schema:e.schema,manifest:e.manifest,sha256:e.sha256,key_id:e.key_id,signature:e.signature});
}
function findArchiveKey(envelope,state){
 if(!hash(envelope.key_id))fail('ARCHIVE_KEY');
 const k=state.keys.get(envelope.key_id);if(!k||k.state==='revoked')fail('ARCHIVE_KEY_QUARANTINE');
 const publicPem=keyFromSpki(k.spki).export({type:'spki',format:'pem'});
 const m=validateManifest(envelope.manifest,envelope.sha256);verifyArchive(envelope,publicPem,envelope.key_id);
 return {k,m};
}
export function archiveTimestampBytes(envelope,ledger,policy,head,now=Date.now()){
 const state=verifyLedger(ledger,policy,head,now);
 const {k}=findArchiveKey(envelope,state);if(k.state!=='active')fail('ARCHIVE_SIGNING_KEY_NOT_ACTIVE');
 return signedBytes(envelope);
}
// Package bytes are anchored independently of any removable signature or timestamp files.
export function packageRecord(envelope,proof){
 return {schema:'tkd365.g34.archive-package.v1',signed_archive:{schema:envelope.schema,manifest:envelope.manifest,sha256:envelope.sha256,key_id:envelope.key_id,signature:envelope.signature},timestamp:{tsa_id:proof.tsa_id,query:proof.query,response:proof.response}};
}
export function verifyPackage(raw,ledger,policy,head,expectedPackageSha,now=Date.now()){
 if(!Buffer.isBuffer(raw)||raw.length>MAX_PACKAGE||!hash(expectedPackageSha)||digest(raw)!==expectedPackageSha)fail('PACKAGE_ANCHOR');
 const p=JSON.parse(raw);
 if(!exact(p,['schema','signed_archive','timestamp'])||p.schema!=='tkd365.g34.archive-package.v1'||!exact(p.timestamp,['tsa_id','query','response']))fail('PACKAGE_SHAPE');
 const signed=signedBytes(p.signed_archive);
 const canonical=bytes(packageRecord(p.signed_archive,p.timestamp));if(!raw.equals(canonical))fail('PACKAGE_ENCODING');
 const state=verifyLedger(ledger,policy,head,now),{k,m}=findArchiveKey(p.signed_archive,state);
 const at=verifyTimestamp(signed,p.timestamp,policy,now);
 if(!utc(at)||at<m.sealed_at||at<k.activated_at||(k.retired_at!==null&&at>=k.retired_at))fail('ARCHIVE_TIME_WINDOW');
 return {hour:m.hour,receipt_count:m.count,manifest_sha256:p.signed_archive.sha256,package_sha256:expectedPackageSha,key_id:p.signed_archive.key_id,
  trusted_at:at,timestamp_sha256:digest(b64(p.timestamp.response)),ledger_head:state.head};
}
export function sealPackage(envelope,proof,ledger,policy,head,now=Date.now()){
 const raw=bytes(packageRecord(envelope,proof)),sha=digest(raw);
 return {raw,anchor:verifyPackage(raw,ledger,policy,head,sha,now)};
}
function secureRead(path,max=MAX_PACKAGE){
 let fd;try{fd=openSync(path,constants.O_RDONLY|constants.O_NOFOLLOW);const s=fstatSync(fd);if(!s.isFile()||s.size<1||s.size>max)fail('FILE_BOUND');const b=Buffer.alloc(s.size+1);let offset=0;while(offset<b.length){const n=readSync(fd,b,offset,b.length-offset,null);if(n===0)break;offset+=n;}if(offset!==s.size)fail('FILE_BOUND');return b.subarray(0,offset);}finally{if(fd!==undefined)closeSync(fd);}
}
function exclusive(path,data){
 let fd;try{fd=openSync(path,constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|constants.O_NOFOLLOW,0o600);writeFileSync(fd,data);fsyncSync(fd);}finally{if(fd!==undefined)closeSync(fd);}
}
function dirs(a,b){
 const x=realpathSync(a),y=realpathSync(b);
 if(!statSync(x).isDirectory()||!statSync(y).isDirectory()||x===y||x.startsWith(y+sep)||y.startsWith(x+sep))fail('REPLICA_SEPARATION');
 return [x,y];
}
function putCopy(dir,sha,raw){
 const path=join(dir,sha+'.json');
 try{exclusive(path,raw);}catch(e){if(e.code!=='EEXIST')throw e;}
 if(!secureRead(path).equals(raw))fail('REPLICA_CONFLICT');
 const d=openSync(dir,constants.O_RDONLY|constants.O_DIRECTORY);try{fsyncSync(d);}finally{closeSync(d);}
}
// Write once and read back both copies. This is not physical object lock/WORM.
export function replicatePackage(raw,ledger,policy,head,sha,primary,secondary,now=Date.now()){
 const anchor=verifyPackage(raw,ledger,policy,head,sha,now);
 for(const dir of dirs(primary,secondary))putCopy(dir,sha,raw);
 return {...anchor,copies_verified:2};
}
export function restorePackage(ledger,policy,head,sha,primary,secondary,destination,now=Date.now()){
 if(!hash(sha))fail('PACKAGE_ANCHOR');
 const locations=dirs(primary,secondary);
 // Never replace a damaged original or an existing restoration target.
 const target=resolve(destination),parent=realpathSync(resolve(target,'..'));
 if(locations.some(d=>parent===d||parent.startsWith(d+sep)))fail('RESTORE_ISOLATION');
 for(let i=0;i<locations.length;i++){
  let raw,anchor;try{raw=secureRead(join(locations[i],sha+'.json'));anchor=verifyPackage(raw,ledger,policy,head,sha,now);}catch{continue;}
  exclusive(target,raw);if(!secureRead(target).equals(raw))fail('RESTORE_READBACK');
  const fd=openSync(parent,constants.O_RDONLY|constants.O_DIRECTORY);try{fsyncSync(fd);}finally{closeSync(fd);}
  return {...anchor,restored_from:i===0?'primary':'secondary'};
 }
 fail('RESTORE_UNAVAILABLE_OR_QUARANTINED');
}
const readJson=(p,max=MAX_PACKAGE)=>JSON.parse(secureRead(p,max));
const writeJson=(p,v)=>exclusive(p,bytes(v));
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  const [cmd,...a]=process.argv.slice(2);
  const policy=(file,pin)=>loadPolicy(secureRead(file,256*1024),pin);
  const ledger=file=>readJson(file,MAX_LEDGER);
  if(cmd==='sign-event'&&a.length===5){const [b,p,pin,key,out]=a;writeJson(out,signEvent(readJson(b,65536),secureRead(key,65536),policy(p,pin)));}
  else if(cmd==='event-query'&&a.length===6){const [b,s,p,pin,tsa,out]=a;const pol=policy(p,pin);exclusive(out,timestampQuery(eventTimestampBytes(readJson(b,65536),readJson(s,65536),pol),pol,tsa));}
  else if(cmd==='append-event'&&a.length===10){const [b,s,q,r,tsa,p,pin,l,head,out]=a;const pol=policy(p,pin);const e=eventRecord(readJson(b,65536),readJson(s,65536),timestampProof(secureRead(q,MAX_TOKEN),secureRead(r,MAX_TOKEN),tsa),pol);const result=appendEvent(ledger(l),pol,head,e);writeJson(out,result.ledger);console.log(JSON.stringify({head:result.head,sequence:result.sequence,trusted_at:result.trusted_at,event_text:result.event_text}));}
  else if(cmd==='verify-ledger'&&a.length===4){const [p,pin,l,head]=a;const state=verifyLedger(ledger(l),policy(p,pin),head);console.log(JSON.stringify({head:state.head,sequence:state.sequence,active:state.active,keys:[...state.keys].map(([id,k])=>({id,state:k.state,activated_at:k.activated_at,retired_at:k.retired_at,revoked_at:k.revoked_at}))}));}
  else if(cmd==='archive-query'&&a.length===7){const [e,p,pin,l,head,tsa,out]=a;const pol=policy(p,pin);exclusive(out,timestampQuery(archiveTimestampBytes(readJson(e),ledger(l),pol,head),pol,tsa));}
  else if(cmd==='seal-package'&&a.length===9){const [e,q,r,tsa,p,pin,l,head,out]=a;const result=sealPackage(readJson(e),timestampProof(secureRead(q,MAX_TOKEN),secureRead(r,MAX_TOKEN),tsa),ledger(l),policy(p,pin),head);exclusive(out,result.raw);console.log(JSON.stringify(result.anchor));}
  else if(cmd==='verify-package'&&a.length===6){const [f,p,pin,l,head,sha]=a;console.log(JSON.stringify(verifyPackage(secureRead(f),ledger(l),policy(p,pin),head,sha)));}
  else if(cmd==='replicate'&&a.length===8){const [f,p,pin,l,head,sha,primary,secondary]=a;console.log(JSON.stringify(replicatePackage(secureRead(f),ledger(l),policy(p,pin),head,sha,primary,secondary)));}
  else if(cmd==='restore'&&a.length===8){const [p,pin,l,head,sha,primary,secondary,destination]=a;console.log(JSON.stringify(restorePackage(ledger(l),policy(p,pin),head,sha,primary,secondary,destination)));}
  else fail('COMMAND');
 }catch{console.error('G34 : contrôle refusé ou restauration indisponible. Aucun résultat de confiance émis.');process.exitCode=1;}
}
