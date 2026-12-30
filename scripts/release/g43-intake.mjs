// G43: incremental offline intake of independently supplied candidate evidence.
// Never creates signatures, contacts infrastructure or authorizes publication.
import {createHash,createPublicKey,verify} from 'node:crypto';
import {constants,openSync,closeSync,fstatSync,readSync,realpathSync,lstatSync} from 'node:fs';
import {resolve,relative,isAbsolute,sep} from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {prepareInstruction} from './g41-instruction.mjs';
import {recheckArchives} from './g42-archive-recheck.mjs';
import {validateQualificationEvidence} from './g38-qualification.mjs';

const roles=Object.freeze({ci_sql:'technical',build_browser:'technical',load:'technical',physical_worm:'infrastructure',physical_multisite:'infrastructure',security_review:'security',data_protection:'privacy'});
export const domains=Object.freeze(Object.keys(roles));
const extras={
 ci_sql:['role-isolation','rollback-boundary'],
 build_browser:['public-free-no-account','offline-replay','cpanel-vps-compatibility'],
 load:['threshold-comparison'],
 physical_worm:['authorized-isolated-exercise'],
 physical_multisite:['authorized-isolated-exercise'],
 security_review:['key-rotation-revocation','independent-review'],
 data_protection:['minor-privacy','guardian-mandate','public-data-minimization']
};
const metrics={load:['records','p95_ms'],physical_worm:['retention_days'],physical_multisite:['rpo_seconds','rto_seconds']};
const dig=b=>createHash('sha256').update(b).digest('hex');
const hash=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const rev=s=>typeof s==='string'&&/^[a-f0-9]{40}$/.test(s);
const exact=(o,ks)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===ks.length&&ks.every(k=>Object.hasOwn(o,k));
const utc=s=>typeof s==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString()===s.replace(/Z$/,s.includes('.')?'Z':'.000Z');
const time=s=>Date.parse(s);
const integer=(n,min=0)=>Number.isSafeInteger(n)&&n>=min;
const require=(ok,code)=>{if(!ok)throw Error(code);};
const raw=o=>Buffer.from(JSON.stringify(o));
const bounded=(b,max)=>{require(Buffer.isBuffer(b)&&b.length>0&&b.length<=max,'SIZE');return b;};
const pinned=(b,pin,max=65536)=>{bounded(b,max);require(hash(pin)&&dig(b)===pin,'PIN');return JSON.parse(b);};
const decode=(s,n)=>{require(typeof s==='string'&&s.length<=128,'ENCODING');const b=Buffer.from(s,'base64');require(b.length===n&&b.toString('base64')===s,'ENCODING');return b;};
const allowedRoles=[...new Set(Object.values(roles))];
const report=(revision,technical,observation,items)=>({
 schema:'tkd365.g43.intake.v1',revision,technical,observation,domains:items,
 received:items.filter(d=>d.status!=='pending').length,
 matched:items.filter(d=>d.status==='signed-evidence-matched').length,
 readiness:technical.status==='archive-and-receipts-replayed'&&observation.integration==='clean'&&items.every(d=>d.status==='signed-evidence-matched')?'eligible-for-institutional-instruction':'not-ready',
 decision:'NO-GO',publication:'blocked',institutionalDecision:'not-granted',physicalQualification:'not-determined',productionAccess:0,publicPortal:'public-free-no-account-no-password'
});
const pending=()=>domains.map(kind=>({kind,role:roles[kind],status:'pending',additionalCriteria:[...extras[kind]],measurements:[...(metrics[kind]??[])]}));

// CI can produce only a provisional dossier. No private files are collected in Actions.
export function collectIntake({revision,read,manifestRaw,run,needs}){
 require(rev(revision),'REVISION');
 const r=prepareInstruction({revision,read,manifestRaw,run,needs});
 return report(revision,{status:r.technical.status,passed:r.technical.passed,required:r.technical.required,manifest_sha256:r.technical.manifest_sha256},{status:'not-provided',integration:'not-observed'},pending());
}

function readPolicy(b,pin,revision,now){
 const p=pinned(b,pin);
 require(exact(p,['schema','revision','checked_at','expires_at','reviewers'])&&p.schema==='tkd365.g43.reviewer-policy.v1'&&p.revision===revision&&utc(p.checked_at)&&utc(p.expires_at)&&time(p.checked_at)<=now&&time(p.checked_at)>=now-86400000&&time(p.expires_at)>=now&&time(p.expires_at)>time(p.checked_at)&&time(p.expires_at)-time(p.checked_at)<=86400000&&Array.isArray(p.reviewers)&&p.reviewers.length===4,'POLICY');
 const map=new Map(),ids=new Set(),keys=new Set(),mandates=new Set();
 for(const r of p.reviewers){
  require(exact(r,['role','assessor_sha256','public_key_der','mandate_sha256','valid_from','valid_until','revoked_at'])&&allowedRoles.includes(r.role)&&!map.has(r.role)&&hash(r.assessor_sha256)&&!ids.has(r.assessor_sha256)&&hash(r.mandate_sha256)&&!mandates.has(r.mandate_sha256)&&utc(r.valid_from)&&utc(r.valid_until)&&time(r.valid_from)<time(r.valid_until)&&(r.revoked_at===null||utc(r.revoked_at)&&time(r.revoked_at)<=time(p.checked_at)&&time(r.revoked_at)>=time(r.valid_from)),'REVIEWER');
  const der=decode(r.public_key_der,44),key=createPublicKey({key:der,type:'spki',format:'der'}),id=dig(der);
  require(key.asymmetricKeyType==='ed25519'&&key.export({type:'spki',format:'der'}).equals(der)&&!keys.has(id),'REVIEWER_KEY');
  ids.add(r.assessor_sha256);keys.add(id);mandates.add(r.mandate_sha256);map.set(r.role,{...r,key});
 }
 return map;
}
const thresholdKeys=['min_records','max_p95_ms','min_retention_days','max_rpo_seconds','max_rto_seconds'];
function readPlan(b,pin,revision,manifestPin,now){
 const p=pinned(b,pin);
 require(exact(p,['schema','revision','manifest_sha256','environment_sha256','authorization_sha256','approved_at','expires_at','scope','data_classification','thresholds'])&&p.schema==='tkd365.g43.exercise-plan.v1'&&p.revision===revision&&p.manifest_sha256===manifestPin&&hash(p.environment_sha256)&&hash(p.authorization_sha256)&&utc(p.approved_at)&&utc(p.expires_at)&&time(p.approved_at)<=now&&time(p.expires_at)>=now&&time(p.expires_at)>time(p.approved_at)&&time(p.expires_at)-time(p.approved_at)<=30*86400000&&p.scope==='authorized-isolated-reversible'&&p.data_classification==='synthetic-redacted'&&exact(p.thresholds,thresholdKeys)&&thresholdKeys.every(k=>integer(p.thresholds[k],k==='max_rpo_seconds'?0:1)),'PLAN');
 return p;
}
const receiptKeys=['schema','revision','manifest_sha256','plan_sha256','kind','assessor_sha256','evidence_sha256','signed_at','verdict','additional','measurements'];
// The signed serialization is fixed, including canonical nested field order. External
// reviewers sign elsewhere. This verifier never generates keys or a signature.
export function submissionBytes(a){
 const x=Object.fromEntries(receiptKeys.map(k=>[k,a[k]]));
 x.additional=a.additional.map(c=>({criterion:c.criterion,verdict:c.verdict,proof_sha256:c.proof_sha256}));
 x.measurements=Object.fromEntries((metrics[a.kind]??[]).map(k=>[k,a.measurements[k]]));
 return Buffer.concat([Buffer.from('TKD365-G43-SUBMISSION-v1\0'),raw(x)]);
}
function compareMetrics(kind,m,t){
 if(kind==='load')return m.records>=t.min_records&&m.p95_ms<=t.max_p95_ms;
 if(kind==='physical_worm')return m.retention_days>=t.min_retention_days;
 if(kind==='physical_multisite')return m.rpo_seconds<=t.max_rpo_seconds&&m.rto_seconds<=t.max_rto_seconds;
 return true;
}
function checkDomain({kind,revision,manifestPin,plan,planPin,reviewer,read,proof,now}){
 const role=roles[kind];
 let b;
 try{b=read(kind+'/submission.json',8192);}catch(e){if(e?.code==='ENOENT')return {...pending().find(d=>d.kind===kind)};throw e;}
 const a=JSON.parse(bounded(b,8192));
 require(exact(a,[...receiptKeys,'signature'])&&a.schema==='tkd365.g43.submission.v1'&&a.revision===revision&&a.manifest_sha256===manifestPin&&a.plan_sha256===planPin&&a.kind===kind&&a.assessor_sha256===reviewer.assessor_sha256&&hash(a.evidence_sha256)&&utc(a.signed_at)&&time(a.signed_at)<=now&&time(a.signed_at)>=time(plan.approved_at)&&time(a.signed_at)>=time(reviewer.valid_from)&&time(a.signed_at)<=time(reviewer.valid_until)&&now<=time(reviewer.valid_until)&&reviewer.revoked_at===null&&['passed','failed'].includes(a.verdict)&&Array.isArray(a.additional)&&a.additional.length===extras[kind].length&&exact(a.measurements,metrics[kind]??[])&&Object.values(a.measurements).every(n=>integer(n)),'SUBMISSION');
 const seen=new Set();
 for(const c of a.additional){require(exact(c,['criterion','verdict','proof_sha256'])&&extras[kind].includes(c.criterion)&&!seen.has(c.criterion)&&['passed','failed'].includes(c.verdict)&&hash(c.proof_sha256),'ADDITIONAL');seen.add(c.criterion);}
 require(verify(null,submissionBytes(a),reviewer.key,decode(a.signature,64)),'SIGNATURE');
 proof(role+'/mandate.bin',reviewer.mandate_sha256);
 const eRaw=bounded(read(kind+'/evidence.json',65536),65536),e=JSON.parse(eRaw);
 const checked=validateQualificationEvidence(eRaw,a.evidence_sha256,revision);
 require(checked.kind===kind&&checked.assessor_sha256===a.assessor_sha256&&checked.scope==='external_attestation'&&time(e.measured_at)>=time(plan.approved_at)&&time(e.measured_at)>=time(reviewer.valid_from)&&time(e.measured_at)<=time(a.signed_at),'EVIDENCE');
 for(const c of e.checks)proof(kind+'/proofs/'+c.criterion+'.bin',c.proof_sha256);
 for(const c of a.additional)proof(kind+'/additional/'+c.criterion+'.bin',c.proof_sha256);
 const passed=checked.verdict==='passed'&&a.additional.every(c=>c.verdict==='passed')&&compareMetrics(kind,a.measurements,plan.thresholds);
 require(a.verdict===(passed?'passed':'failed'),'VERDICT_CONTRADICTION');
 return {kind,role,status:passed?'signed-evidence-matched':'signed-adverse',submission_sha256:dig(b),evidence_sha256:a.evidence_sha256};
}
// Replays the actual four ZIPs before any independent materials can be matched.
// This deliberately does not accept a previously generated G42 JSON as evidence.
export function reviewIntake({revision,observationRaw,observationPin,zipDir,policyRaw,policyPin,planRaw,planPin,read,now=Date.now()}){
 require(rev(revision)&&Number.isFinite(now),'CONTEXT');
 const r=recheckArchives({revision,observationRaw,observationPin,zipDir,now});
 const p=readPlan(planRaw,planPin,revision,r.manifest_sha256,now),reviewers=readPolicy(policyRaw,policyPin,revision,now);
 let total=0;const proof=(name,pin)=>{
  const b=bounded(read(name,8*1024*1024),8*1024*1024);total+=b.length;
  require(total<=64*1024*1024&&dig(b)===pin,'PROOF');
 };
 proof('authorization.bin',p.authorization_sha256);
 const items=domains.map(kind=>{
  try{return checkDomain({kind,revision,manifestPin:r.manifest_sha256,plan:p,planPin,reviewer:reviewers.get(roles[kind]),read,proof,now});}
  catch{return {kind,role:roles[kind],status:'invalid-or-incomplete'};}
 });
 return {...report(revision,{status:'archive-and-receipts-replayed',passed:r.contentIntegrity.passed,required:r.contentIntegrity.required,manifest_sha256:r.manifest_sha256},{status:r.mode,integration:r.integrationAtObservation,observation_sha256:r.observation_sha256,base_sha:r.base_sha,run:r.run},items),policy_sha256:policyPin,plan_sha256:planPin};
}
// Fixed names only, regular files, no links, bounded descriptor reads. Private
// intake root must be access-controlled by the operator and outside source checkout.
export function safeReader(root){
 const base=realpathSync(root);
 require(lstatSync(root).isDirectory()&&!lstatSync(root).isSymbolicLink(),'ROOT');
 return (name,max=2*1024*1024)=>{
  const p=resolve(base,name),rel=relative(base,p);
  require(rel&&!isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+sep)&&realpathSync(p)===p,'PATH');
  const fd=openSync(p,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
  try{
   const before=fstatSync(fd);require(before.isFile()&&before.size>0&&before.size<=max,'FILE');
   const b=Buffer.alloc(before.size);let offset=0;
   while(offset<b.length){const n=readSync(fd,b,offset,b.length-offset,null);require(n>0,'FILE_CHANGED');offset+=n;}
   require(readSync(fd,Buffer.alloc(1),0,1,null)===0,'FILE_CHANGED');
   const after=fstatSync(fd);
   require(b.length===before.size&&after.size===before.size&&after.mtimeMs===before.mtimeMs&&after.ctimeMs===before.ctimeMs,'FILE_CHANGED');
   return b;
  }finally{closeSync(fd);}
 };
}
function main(){
 const root=fileURLToPath(new URL('../../',import.meta.url));
 const git=args=>execFileSync('git',args,{cwd:root,encoding:'utf8'}).trim();
 require(realpathSync(git(['rev-parse','--show-toplevel']))===realpathSync(root),'CHECKOUT');
 const revision=git(['rev-parse','HEAD']),[cmd,...a]=process.argv.slice(2);
 let r;
 if(cmd==='collect'&&!a.length){
  const read=safeReader(resolve(root,'quality-results'));
  r=collectIntake({revision,read,manifestRaw:read('reception/g40-manifest.json'),run:{run_id:process.env.GITHUB_RUN_ID,attempt:process.env.GITHUB_RUN_ATTEMPT,event:process.env.GITHUB_EVENT_NAME},needs:{quick:process.env.G40_QUICK_RESULT,business:process.env.G40_BUSINESS_RESULT,full:process.env.G40_FULL_RESULT}});
 }else if(cmd==='review'&&a.length===9){
  const [expected,observationPath,observationPin,zipDir,policyPath,policyPin,planPath,planPin,privateDir]=a;
  require(expected===revision&&!git(['status','--porcelain','--untracked-files=no']),'CHECKOUT_REVISION');
  const outside=p=>{const absolute=realpathSync(p),rel=relative(realpathSync(root),absolute);require(rel==='..'||rel.startsWith('..'+sep)||isAbsolute(rel),'PRIVATE_OUTSIDE_CHECKOUT');return absolute;};
  const file=p=>{const absolute=outside(p);return safeReader(resolve(absolute,'..'))(absolute,65536);};
  r=reviewIntake({revision,observationRaw:file(observationPath),observationPin,zipDir:outside(zipDir),policyRaw:file(policyPath),policyPin,planRaw:file(planPath),planPin,read:safeReader(outside(privateDir))});
 }else require(false,'USAGE');
 console.log(JSON.stringify(r,null,2));
 if(r.technical.status==='incomplete'||cmd==='review'&&r.readiness!=='eligible-for-institutional-instruction')process.exitCode=1;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 try{main();}catch{console.error('G43 : réception refusée ; aucune autorisation.');process.exitCode=1;}
}
