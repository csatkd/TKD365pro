// Offline evidence gate. No connection, mutation, deployment or approval.
// The gate verifies local structure/bytes, not authenticity of human attestations.
import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, open, readdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { assertPassedQuality, verifyHandoff } from './release-handoff.mjs';

export const pilotChecks=Object.freeze([
  ['environment-isolation','technical'], ['hosting-and-proxy','technical'],
  ['auth-federation-admin','functional'], ['auth-league-organizer','functional'],
  ['auth-two-clubs','privacy'], ['auth-coaches-officials','functional'],
  ['auth-athlete-adult-minor','privacy'], ['auth-spectator-press','privacy'],
  ['registration-weigh-in-draw','functional'], ['kyorugi-scores-pss','functional'],
  ['poomsae-casse-results','functional'], ['publication-ranking-exports','functional'],
  ['offline-reconnection-conflicts','technical'], ['private-documents-scanner','privacy'],
  ['progressive-load','technical'], ['sql-storage-restore','technical'],
  ['incident-monitoring-drain','technical'], ['rollback-reconciliation','technical'],
  ['minor-data-guardrails','privacy'], ['pilot-scope-training-support','functional'],
].map(([id,role])=>Object.freeze({id,role})));
const roles=['technical','functional','privacy'];
const hex=(v,len)=>typeof v==='string'&&v.length===len&&/^[a-f0-9]+$/.test(v);
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const opaque=v=>typeof v==='string'&&/^[A-Z][A-Z0-9_-]{2,31}$/.test(v);
const exact=(obj,keys)=>!!obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).length===keys.length&&keys.every(k=>Object.hasOwn(obj,k));
const integer=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const utc=v=>typeof v==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v?Date.parse(v):NaN;
const within=(v,start,end)=>Number.isFinite(utc(v))&&utc(v)>=start&&utc(v)<=end;
const rate=(v,max)=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=max;
const day=86400000;
const headerKeys=['schema','scope','pilotKind','revision','environment','target','qualitySha256','manifestSha256','campaignStart','campaignEnd','reviews','pilot','load','restore','checks'];
const rowKeys=['id','status','scope','revision','environment','manifestSha256','observedAt','reviewer','proofSha256'];

function validLoad(load,start,end){
  if(!exact(load,['agreedAt','maxP95Ms','maxUnexpectedRate','maxThrottleRate','stages'])
    ||!within(load.agreedAt,start,end)||!integer(load.maxP95Ms,1,120000)
    ||!rate(load.maxUnexpectedRate,.05)||!rate(load.maxThrottleRate,.1)
    ||!Array.isArray(load.stages)||load.stages.length!==3)return false;
  let previous=utc(load.agreedAt);
  return load.stages.every((s,i)=>{
    if(!exact(s,['accounts','observedAt','attempted','passed','unexpected','throttled','p95Ms','integrityFailures','isolationFailures'])
      ||s.accounts!==[25,50,100][i]||!within(s.observedAt,previous,end)||utc(s.observedAt)<=previous||!integer(s.attempted,s.accounts,1000000)
      ||!integer(s.passed,0,s.attempted)||!integer(s.unexpected,0,s.attempted)||!integer(s.throttled,0,s.attempted)
      ||s.passed+s.unexpected+s.throttled!==s.attempted||s.passed===0
      ||s.unexpected/s.attempted>load.maxUnexpectedRate||s.throttled/s.attempted>load.maxThrottleRate
      ||!integer(s.p95Ms,1,load.maxP95Ms)||s.integrityFailures!==0||s.isolationFailures!==0)return false;
    previous=utc(s.observedAt);return true;
  });
}
function validRestore(restore,start,end){
  return exact(restore,['agreedAt','observedAt','rpoSeconds','rtoSeconds','lostSeconds','restoreSeconds','sqlIntegrity','storageExpected','storageVerified','rlsRechecked','distinctRestoreProject'])
    &&within(restore.agreedAt,start,end)&&within(restore.observedAt,utc(restore.agreedAt),end)&&utc(restore.observedAt)>utc(restore.agreedAt)
    &&integer(restore.rpoSeconds,0,604800)&&integer(restore.rtoSeconds,1,604800)
    &&integer(restore.lostSeconds,0,restore.rpoSeconds)&&integer(restore.restoreSeconds,1,restore.rtoSeconds)
    &&restore.sqlIntegrity===true&&integer(restore.storageExpected,1,1000000)
    &&restore.storageVerified===restore.storageExpected&&restore.rlsRechecked===true&&restore.distinctRestoreProject===true;
}
function validPilot(p){
  return exact(p,['clubs','participants','events','realPersonalData','realNotifications','realPayments','productionWrites'])
    &&integer(p.clubs,1,3)&&integer(p.participants,1,100)&&p.events===1
    &&p.realPersonalData===false&&p.realNotifications===false&&p.realPayments===false&&p.productionWrites===false;
}

/** Pure evaluator; verified proofs are computed by the local reader, not taken
 * from the dossier. Only fixed control identifiers and statuses are emitted. */
export function evaluatePilotDossier(dossier,{revision,qualitySha256,manifestSha256,qualityVerified=false,handoffVerified=false,proofHashes=new Map(),now=Date.now()}={}){
  const flags=[];
  const flag=(id,passed)=>flags.push({id,passed:!!passed});
  const d=dossier??{};
  const start=utc(d.campaignStart),end=utc(d.campaignEnd);
  flag('dossier-format',exact(d,headerKeys)&&d.schema===1&&d.scope==='isolated-staging'&&d.pilotKind==='synthetic-club-rehearsal'&&typeof d.environment==='string'&&/^STAGING-[A-Z0-9_-]{2,24}$/.test(d.environment)&&['cpanel','vps'].includes(d.target));
  flag('exact-revision-and-digests',hex(revision,40)&&d.revision===revision&&hex(qualitySha256,64)&&d.qualitySha256===qualitySha256&&hex(manifestSha256,64)&&d.manifestSha256===manifestSha256);
  flag('exact-full-quality',qualityVerified===true);
  flag('exact-candidate-bytes',handoffVerified===true);
  const campaignValid=Number.isFinite(start)&&Number.isFinite(end)&&start<=end&&end<=now&&end-start<=30*day&&now-end<=30*day;
  flag('recent-campaign',campaignValid);
  const reviewers=new Map();
  const reviewsValid=Array.isArray(d.reviews)&&d.reviews.length===roles.length&&d.reviews.every(r=>{
    if(!exact(r,['role','reviewer','reviewedAt'])||!roles.includes(r.role)||reviewers.has(r.role)||!opaque(r.reviewer)||!within(r.reviewedAt,end,now))return false;
    reviewers.set(r.role,r.reviewer);return true;
  })&&new Set(reviewers.values()).size===roles.length;
  flag('independent-human-reviews',reviewsValid);
  flag('bounded-synthetic-pilot',validPilot(d.pilot));
  flag('load-targets-and-integrity',campaignValid&&validLoad(d.load,start,end));
  flag('restore-targets-and-integrity',campaignValid&&validRestore(d.restore,start,end));
  const rows=Array.isArray(d.checks)?d.checks:[],counts=new Map();
  for(const row of rows)counts.set(row?.id,(counts.get(row?.id)??0)+1);
  flag('exact-check-inventory',rows.length===pilotChecks.length&&pilotChecks.every(c=>counts.get(c.id)===1));
  const checks=pilotChecks.map(c=>{
    const row=rows.find(r=>r?.id===c.id);
    const passed=exact(row,rowKeys)&&counts.get(c.id)===1&&row.status==='passed'&&row.scope==='isolated-staging'
      &&row.revision===revision&&row.environment===d.environment&&row.manifestSha256===manifestSha256
      &&campaignValid&&within(row.observedAt,start,end)&&reviewsValid&&row.reviewer===reviewers.get(c.role)
      &&hex(row.proofSha256,64)&&proofHashes.get(c.id)===row.proofSha256
      &&(c.id!=='progressive-load'||(validLoad(d.load,start,end)&&utc(row.observedAt)>=utc(d.load.stages[2].observedAt)))
      &&(c.id!=='sql-storage-restore'||(validRestore(d.restore,start,end)&&utc(row.observedAt)>=utc(d.restore.observedAt)));
    return {id:c.id,passed:!!passed};
  });
  const passed=flags.every(f=>f.passed)&&checks.every(c=>c.passed);
  return {schema:1,scope:'offline-evidence-review',status:passed?'eligible-for-human-pilot-review':'no-go',publication:'blocked',realDataPilot:'blocked',proofAuthenticity:'human-verification-required',flags,checks};
}

async function ordinaryDir(path){
  const stat=await lstat(path);
  if(!stat.isDirectory()||stat.isSymbolicLink())throw Error('Directory refused');
}
async function readPrivate(path,limit){
  const stat=await lstat(path);
  if(!stat.isFile()||stat.isSymbolicLink()||stat.size<=0||stat.size>limit)throw Error('File refused');
  const handle=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW);
  try{
    const opened=await handle.stat();
    if(!opened.isFile()||opened.size!==stat.size||opened.ino!==stat.ino||opened.dev!==stat.dev)throw Error('File changed');
    const buffer=Buffer.alloc(opened.size);
    let offset=0;
    while(offset<buffer.length){const {bytesRead}=await handle.read(buffer,offset,buffer.length-offset,offset);if(!bytesRead)throw Error('File changed');offset+=bytesRead;}
    if((await handle.stat()).size!==buffer.length)throw Error('File changed');
    return buffer;
  }finally{await handle.close();}
}
const parse=bytes=>JSON.parse(bytes.toString('utf8'));

/** Only an explicitly selected, private, immutable dossier; fixed filenames;
 * the candidate's independent original manifest must be retained separately
 * from its internal manifest. No URLs, subprocess or file writes here. */
export async function checkPilotDirectory(directory,{revision,now=Date.now()}){
  const root=resolve(directory),proofDir=join(root,'evidence');
  await ordinaryDir(root);await ordinaryDir(proofDir);
  const expected=['evidence','handoff','pilot.json','quality-report.json','release-artifacts.json'];
  if((await readdir(root)).sort().join('|')!==expected.sort().join('|'))throw Error('Unexpected dossier entries');
  const allowed=new Set(pilotChecks.map(c=>c.id+'.proof'));
  if((await readdir(proofDir)).some(name=>!allowed.has(name)))throw Error('Unexpected evidence entries');
  const dossier=parse(await readPrivate(join(root,'pilot.json'),131072));
  const qualityBytes=await readPrivate(join(root,'quality-report.json'),262144);
  const manifestBytes=await readPrivate(join(root,'release-artifacts.json'),2097152);
  let qualityVerified=false,handoffVerified=false;
  try{assertPassedQuality(parse(qualityBytes),revision);qualityVerified=true;}catch{/* no-go */}
  try{
    const manifest=parse(manifestBytes);
    // Bound the number and size of reads performed by the existing handoff verifier.
    for(const kind of ['web','api']){
      const files=manifest[kind]?.files;
      if(!Array.isArray(files)||files.length>10000||files.some(f=>!integer(f?.bytes,0,64*1024*1024))
        ||files.reduce((n,f)=>n+f.bytes,0)>512*1024*1024)throw Error('Manifest capacity refused');
    }
    await ordinaryDir(join(root,'handoff'));
    await readPrivate(join(root,'handoff','release-artifacts.json'),2097152);
    await verifyHandoff({directory:join(root,'handoff'),trustedManifest:manifest,revision,mode:'candidate'});
    handoffVerified=true;
  }catch{/* no-go */}
  const proofHashes=new Map();
  for(const c of pilotChecks){
    try{proofHashes.set(c.id,hash(await readPrivate(join(proofDir,c.id+'.proof'),2*1024*1024)));}catch{/* no-go */}
  }
  return evaluatePilotDossier(dossier,{revision,qualitySha256:hash(qualityBytes),manifestSha256:hash(manifestBytes),qualityVerified,handoffVerified,proofHashes,now});
}
