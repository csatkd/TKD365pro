// G35 durable, offline handoff. SQL worker role and G34 attestor remain independent.
// No network access, provider credentials, scheduler registration or production changes.
import {openSync,closeSync,fstatSync,readSync,writeFileSync,fsyncSync,realpathSync,statSync,constants} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {signArchive,validateManifest} from './g33-receipt-archive.mjs';
import {digest,loadPolicy,verifyLedger,archiveTimestampBytes,timestampQuery,timestampProof,sealPackage,replicatePackage} from './g34-trust-chain.mjs';

const HEX=/^[0-9a-f]{64}$/,UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MAX=20*1024*1024, MAX_TOKEN=65536;
const fail=code=>{throw Error(code);};
const exact=(o,k)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const hex=v=>typeof v==='string'&&HEX.test(v);
const uuid=v=>typeof v==='string'&&UUID.test(v);
const utc=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v.replace('Z','.000Z');
const json=b=>JSON.parse(b.toString('utf8'));
const bytes=o=>Buffer.from(JSON.stringify(o),'utf8');
function b64(s){
 if(typeof s!=='string'||s.length>Math.ceil(MAX_TOKEN/3)*4||!/^[A-Za-z0-9+/]+={0,2}$/.test(s))fail('QUERY_ENCODING');
 const b=Buffer.from(s,'base64');if(!b.length||b.length>MAX_TOKEN||b.toString('base64')!==s)fail('QUERY_ENCODING');return b;
}
export function validateClaim(c,phase,now=Date.now()){
 if(!exact(c,['status','job_id','hour','phase','lease_id','lease_until','attempt','manifest_sha256','spool_sha256'])||c.status!=='claimed'||
  !uuid(c.job_id)||!uuid(c.lease_id)||!utc(c.hour)||!c.hour.endsWith(':00:00Z')||Date.parse(c.hour)+3600000>now||
  c.phase!==phase||!utc(c.lease_until)||Date.parse(c.lease_until)<=now||Date.parse(c.lease_until)>now+310000||
  !Number.isSafeInteger(c.attempt)||c.attempt<1||c.attempt>6)fail('LEASE');
 if(phase==='prepare'?(c.manifest_sha256!==null||c.spool_sha256!==null):(!hex(c.manifest_sha256)||!hex(c.spool_sha256)))fail('LEASE_EVIDENCE');
 return c;
}
export function readBoundedFile(path,max=MAX){
 let fd;try{fd=openSync(path,constants.O_RDONLY|constants.O_NOFOLLOW);const st=fstatSync(fd);if(!st.isFile()||st.size<1||st.size>max)fail('FILE_BOUND');
 const b=Buffer.alloc(st.size+1);let n=0;while(n<b.length){const k=readSync(fd,b,n,b.length-n,null);if(k===0)break;n+=k;}if(n!==st.size)fail('FILE_BOUND');return b.subarray(0,n);
 }finally{if(fd!==undefined)closeSync(fd);}
}
function put(path,raw){
 let fd;try{fd=openSync(path,constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|constants.O_NOFOLLOW,0o600);writeFileSync(fd,raw);fsyncSync(fd);}
 catch(e){if(e.code!=='EEXIST')throw e;}finally{if(fd!==undefined)closeSync(fd);}
 if(!readBoundedFile(path,Math.max(MAX,raw.length)).equals(raw))fail('SPOOL_CONFLICT');
 const d=openSync(resolve(path,'..'),constants.O_RDONLY|constants.O_DIRECTORY);try{fsyncSync(d);}finally{closeSync(d);}
}
function spoolDir(dir){const root=realpathSync(dir);if(!statSync(root).isDirectory())fail('SPOOL_DIRECTORY');return root;}
function spoolPath(dir,id){if(!uuid(id))fail('JOB_ID');return join(spoolDir(dir),id+'.g35.json');}
function validateSpool(raw,c){
 const s=json(raw);
 if(!exact(s,['schema','job_id','hour','manifest_sha256','key_id','ledger_head_at_prepare','signed_archive','tsa_id','query'])||
  s.schema!=='tkd365.g35.archive-spool.v1'||s.job_id!==c.job_id||s.hour!==c.hour||!hex(s.manifest_sha256)||!hex(s.key_id)||!hex(s.ledger_head_at_prepare)||!hex(s.tsa_id))fail('SPOOL_SHAPE');
 const e=s.signed_archive;
 if(!exact(e,['schema','manifest','sha256','key_id','signature'])||e.schema!=='tkd365.g33.signed-archive.v1'||e.sha256!==s.manifest_sha256||e.key_id!==s.key_id||
  validateManifest(e.manifest,e.sha256).hour!==s.hour)fail('SPOOL_MANIFEST');
 b64(s.query);if(!bytes(s).equals(raw))fail('SPOOL_ENCODING');
 if(c.phase==='attest'&&(s.manifest_sha256!==c.manifest_sha256||digest(raw)!==c.spool_sha256))fail('SPOOL_ANCHOR');return s;
}
// Durable output before advancement. Replaying the same job never generates a replacement
// timestamp query. A lost or corrupt spool is an incident, not an excuse to overwrite.
export function prepareSpool(claim,archive,privatePem,policy,ledger,head,tsaId,dir,now=Date.now()){
 const c=validateClaim(claim,'prepare',now);
 const m=validateManifest(archive.manifest,archive.sha256);
 if(archive.status!=='sealed'||archive.hour!==c.hour||m.hour!==c.hour||archive.receipt_count!==m.count)fail('ARCHIVE_BINDING');
 const state=verifyLedger(ledger,policy,head,now);if(!state.active)fail('NO_ACTIVE_KEY');
 const file=spoolPath(dir,c.job_id);let raw;
 try{raw=readBoundedFile(file);}catch(e){if(e.code!=='ENOENT')throw e;}
 if(raw){
  const prior=validateSpool(raw,c);
  if(prior.manifest_sha256!==archive.sha256||prior.signed_archive.manifest!==archive.manifest||prior.tsa_id!==tsaId)fail('SPOOL_CONFLICT');
  archiveTimestampBytes(prior.signed_archive,ledger,policy,head,now);
 }else{
  const e=signArchive(archive,privatePem,state.active);
  const q=timestampQuery(archiveTimestampBytes(e,ledger,policy,head,now),policy,tsaId);
  raw=bytes({schema:'tkd365.g35.archive-spool.v1',job_id:c.job_id,hour:c.hour,manifest_sha256:archive.sha256,key_id:e.key_id,
   ledger_head_at_prepare:head,signed_archive:e,tsa_id:tsaId,query:q.toString('base64')});
  put(file,raw);
 }
 const s=validateSpool(raw,c);
 put(join(spoolDir(dir),c.job_id+'.tsq'),b64(s.query));
 return {job_id:c.job_id,manifest_sha256:s.manifest_sha256,spool_sha256:digest(raw),state:'awaiting_timestamp'};
}
export function finalizeSpool(claim,response,policy,ledger,head,dir,primary,secondary,now=Date.now()){
 const c=validateClaim(claim,'attest',now),raw=readBoundedFile(spoolPath(dir,c.job_id)),s=validateSpool(raw,c);
 const proof=timestampProof(b64(s.query),response,s.tsa_id);
 const p=sealPackage(s.signed_archive,proof,ledger,policy,head,now);
 // Persist the exact verified reply; a different reply for the same query requires review.
 put(join(spoolDir(dir),c.job_id+'.response.tsr'),response);
 const file=join(spoolDir(dir),p.anchor.package_sha256+'.package.json');
 put(file,p.raw);
 const custody=replicatePackage(p.raw,ledger,policy,head,p.anchor.package_sha256,primary,secondary,now);
 return {job_id:c.job_id,spool_sha256:digest(raw),...custody,state:'awaiting_independent_anchor'};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  const [cmd,...a]=process.argv.slice(2);
  const p=(f,pin)=>loadPolicy(readBoundedFile(f,256*1024),pin);
  const l=f=>json(readBoundedFile(f,80*1024*1024));
  if(cmd==='prepare'&&a.length===9){
   const [claim,archive,key,policy,pin,ledger,head,tsa,spool]=a;
   console.log(JSON.stringify(prepareSpool(json(readBoundedFile(claim,65536)),json(readBoundedFile(archive)),readBoundedFile(key,65536),p(policy,pin),l(ledger),head,tsa,spool)));
  }else if(cmd==='finalize'&&a.length===9){
   const [claim,response,policy,pin,ledger,head,spool,primary,secondary]=a;
   console.log(JSON.stringify(finalizeSpool(json(readBoundedFile(claim,65536)),readBoundedFile(response,MAX_TOKEN),p(policy,pin),l(ledger),head,spool,primary,secondary)));
  }else fail('COMMAND');
 }catch{console.error('G35 : traitement refusé ou incomplet. Conserver les preuves et instruire la reprise.');process.exitCode=1;}
}
