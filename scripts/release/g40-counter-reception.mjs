// G40 offline reception: same-revision CI provenance and externally signed
// contradictory review. No network, private keys, production access or release authority.
import {createHash,createPublicKey,verify} from 'node:crypto';
import {readFileSync,lstatSync,realpathSync,mkdirSync,writeFileSync} from 'node:fs';
import {resolve,relative,sep} from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {inspectReception,evidenceNames} from './g39-reception.mjs';
import {validateQualificationEvidence} from './g38-qualification.mjs';

const digest=b=>createHash('sha256').update(b).digest('hex');
const sha=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const rev=v=>typeof v==='string'&&/^[a-f0-9]{40}$/.test(v);
const numeric=v=>typeof v==='string'&&/^[1-9][0-9]{0,19}$/.test(v);
const event=v=>['push','pull_request','workflow_dispatch'].includes(v);
const exact=(o,ks)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===ks.length&&ks.every(k=>Object.hasOwn(o,k));
const parse=b=>JSON.parse(b.toString('utf8'));
const raw=o=>Buffer.from(JSON.stringify(o));
const fail=code=>{throw Error(code);};
const MAX=2*1024*1024;
const jobs=['quick','business','full'];
const roles={ci_sql:'technical',build_browser:'technical',load:'technical',physical_worm:'infrastructure',physical_multisite:'infrastructure',security_review:'security',data_protection:'privacy'};
export const assessmentKinds=Object.freeze(Object.keys(roles));
export const ciEvidenceNames=Object.freeze([...evidenceNames,...jobs.map(j=>j+'/g40-ci-job.json')]);
const statuses=['success','failure','cancelled','skipped'];
function validRun(run){
 return exact(run,['run_id','attempt','event'])&&numeric(run.run_id)&&numeric(run.attempt)&&event(run.event);
}
function validNeeds(needs){
 return exact(needs,jobs)&&jobs.every(j=>statuses.includes(needs[j]));
}
export function jobReceipt(revision,run,job,status){
 if(!rev(revision)||!validRun(run)||!jobs.includes(job)||!statuses.includes(status))fail('CI_JOB_CONTEXT');
 return {schema:'tkd365.g40.ci-job.v1',revision,run,job,status,scope:'isolated-synthetic'};
}
function bytes(read,name,max=MAX){
 const b=read(name);if(!Buffer.isBuffer(b)||!b.length||b.length>max)fail('EVIDENCE_SIZE');return b;
}
function pinned(b,pin,max=MAX){
 if(!Buffer.isBuffer(b)||!b.length||b.length>max||!sha(pin)||digest(b)!==pin)fail('EXTERNAL_PIN');return parse(b);
}
export function collectCounterReception({revision,run,needs,read,expectedManifest=null}){
 const context=rev(revision)&&validRun(run)&&validNeeds(needs);
 const entries=[],checks=[],seen=new Map();
 for(const name of ciEvidenceNames){
  try{const b=bytes(read,name);seen.set(name,b);entries.push({name,sha256:digest(b)});}
  catch{checks.push({name,status:'missing-or-unreadable'});}
 }
 const g39=inspectReception({revision,read:n=>{if(!seen.has(n))fail('MISSING');return seen.get(n);}}).report;
 for(const c of g39.checks)if(seen.has(c.name))checks.push(c);
 for(const job of jobs){
  const name=job+'/g40-ci-job.json';if(!seen.has(name))continue;
  let ok=false;
  try{
   const r=parse(seen.get(name));
   ok=Boolean(context&&exact(r,['schema','revision','run','job','status','scope'])&&r.schema==='tkd365.g40.ci-job.v1'&&r.revision===revision
    &&r.job===job&&r.status==='success'&&r.scope==='isolated-synthetic'&&validRun(r.run)&&run.run_id===r.run.run_id&&run.attempt===r.run.attempt&&run.event===r.run.event&&needs[job]==='success');
  }catch{}
  checks.push({name,status:ok?'passed':'invalid-or-failed'});
 }
 const manifest={schema:'tkd365.g40.ci-manifest.v1',revision:rev(revision)?revision:null,run:validRun(run)?run:null,needs:validNeeds(needs)?needs:null,entries};
 let pinMatch=true;
 if(expectedManifest){
  const m=expectedManifest;
  pinMatch=exact(m,['schema','revision','run','needs','entries'])&&m.schema===manifest.schema&&m.revision===revision&&validRun(m.run)&&validNeeds(m.needs)
    &&run.run_id===m.run.run_id&&run.attempt===m.run.attempt&&run.event===m.run.event&&jobs.every(j=>needs[j]===m.needs[j])&&Array.isArray(m.entries)&&m.entries.length===ciEvidenceNames.length;
  if(pinMatch){
   const pins=new Map();
   for(const e of m.entries){
    if(!exact(e,['name','sha256'])||!ciEvidenceNames.includes(e.name)||!sha(e.sha256)||pins.has(e.name)){pinMatch=false;break;}
    pins.set(e.name,e.sha256);
   }
   pinMatch=pinMatch&&entries.length===ciEvidenceNames.length&&entries.every(e=>pins.get(e.name)===e.sha256);
  }
 }
 const passed=checks.filter(c=>c.status==='passed').length;
 const all=Boolean(context&&pinMatch&&passed===ciEvidenceNames.length&&checks.length===ciEvidenceNames.length);
 const report={schema:'tkd365.g40.counter-reception.v1',revision:manifest.revision,run:manifest.run,scope:'isolated-synthetic',needs:manifest.needs,passed,required:ciEvidenceNames.length,checks,
  technicalStatus:all?'same-run-automated-evidence-collected':'incomplete',manifestMatch:expectedManifest?Boolean(pinMatch):null,
  contradictoryReview:'not-qualified',decision:'NO-GO',publication:'blocked',institutionalDecision:'not-granted',productionAccess:0};
 return {report,manifest};
}

function decode(s,len){
 if(typeof s!=='string'||s.length>512)fail('BASE64');
 const b=Buffer.from(s,'base64');if(b.length!==len||b.toString('base64')!==s)fail('BASE64');return b;
}
function policy(rawPolicy,pin){
 const p=pinned(rawPolicy,pin,64*1024);
 if(!exact(p,['schema','reviewers'])||p.schema!=='tkd365.g40.reviewer-policy.v1'||!Array.isArray(p.reviewers)||p.reviewers.length!==4)fail('REVIEWER_POLICY');
 const byRole=new Map(),ids=new Set(),keys=new Set();
 for(const v of p.reviewers){
  if(!exact(v,['role','assessor_sha256','public_key_der'])||!Object.values(roles).includes(v.role)||byRole.has(v.role)||!sha(v.assessor_sha256)||ids.has(v.assessor_sha256))fail('REVIEWER_INDEPENDENCE');
  const der=decode(v.public_key_der,44),key=createPublicKey({key:der,format:'der',type:'spki'}),keyId=digest(der);
  if(key.asymmetricKeyType!=='ed25519'||keys.has(keyId)||!key.export({type:'spki',format:'der'}).equals(der))fail('REVIEWER_KEY');
  ids.add(v.assessor_sha256);keys.add(keyId);byRole.set(v.role,{...v,key});
 }
 return byRole;
}
const utc=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
export function assessmentBytes(a){
 return Buffer.concat([Buffer.from('TKD365-G40-ASSESSMENT-v1\0'),raw({
  schema:a.schema,revision:a.revision,manifest_sha256:a.manifest_sha256,kind:a.kind,assessor_sha256:a.assessor_sha256,
  evidence_sha256:a.evidence_sha256,signed_at:a.signed_at,verdict:a.verdict,
 })]);
}
// The reviewer must inspect the actual supporting evidence independently. Signature
// verification and proof hashes authenticate statements and bytes, not physical reality.
export function verifyCounterReception({revision,read,manifestRaw,manifestPin,policyRaw,policyPin,readAssessment,now=Date.now()}){
 if(!rev(revision)||!Number.isFinite(now))fail('REVISION_OR_TIME');
 const manifest=pinned(manifestRaw,manifestPin);
 if(manifest.revision!==revision||!validRun(manifest.run)||!validNeeds(manifest.needs))fail('CI_MANIFEST_CONTEXT');
 const {report}=collectCounterReception({revision,run:manifest.run,needs:manifest.needs,read,expectedManifest:manifest});
 if(report.technicalStatus==='incomplete'||!report.manifestMatch)fail('CI_EVIDENCE_INCOMPLETE');
 const reviewers=policy(policyRaw,policyPin),assessments=[];let totalBytes=0;
 for(const kind of assessmentKinds){
  // Fixed names; no user-provided path embedded in the manifest.
  const aRaw=bytes(readAssessment,kind+'/attestation.json',8192),a=parse(aRaw);
  const evidence=bytes(readAssessment,kind+'/evidence.json',65536);
  const reviewer=reviewers.get(roles[kind]);
  if(!exact(a,['schema','revision','manifest_sha256','kind','assessor_sha256','evidence_sha256','signed_at','verdict','signature'])
   ||a.schema!=='tkd365.g40.assessment.v1'||a.revision!==revision||a.manifest_sha256!==manifestPin||a.kind!==kind
   ||a.assessor_sha256!==reviewer.assessor_sha256||a.verdict!=='passed'||!sha(a.evidence_sha256)||!utc(a.signed_at)
   ||Date.parse(a.signed_at)>now+300000||Date.parse(a.signed_at)<now-30*86400000
   ||!verify(null,assessmentBytes(a),reviewer.key,decode(a.signature,64)))fail('REVIEW_SIGNATURE');
  const checked=validateQualificationEvidence(evidence,a.evidence_sha256,revision),e=parse(evidence);
  if(checked.kind!==kind||checked.assessor_sha256!==a.assessor_sha256||checked.scope!=='external_attestation'||checked.verdict!=='passed'
   ||Date.parse(e.measured_at)>Date.parse(a.signed_at)||Date.parse(e.measured_at)<now-30*86400000)fail('EXTERNAL_EVIDENCE');
  for(const c of e.checks){
   const b=bytes(readAssessment,kind+'/proofs/'+c.criterion+'.bin',8*1024*1024);totalBytes+=b.length;
   if(totalBytes>64*1024*1024||digest(b)!==c.proof_sha256)fail('SUPPORTING_PROOF');
  }
  assessments.push({kind,assessor_sha256:a.assessor_sha256,evidence_sha256:a.evidence_sha256,attestation_sha256:digest(aRaw),status:'signature-and-proof-bytes-matched'});
 }
 return {...report,scope:'externally-pinned-ci-and-signed-assessments',assessments,manifest_sha256:manifestPin,policy_sha256:policyPin,
  contradictoryReview:'eligible-for-institutional-review',physicalClaims:'independent-attestations-require-institutional-validation',
  decision:'NO-GO',publication:'blocked',institutionalDecision:'not-granted'};
}
export function counterMarkdown(r){
 return ['# TKD365 Pro — G40 : procès-verbal contradictoire provisoire','',
  '**NO-GO — aucune autorisation institutionnelle de mise en service.**','',
  'Révision : '+(r.revision??'non vérifiée'),'Exécution CI : '+(r.run?r.run.run_id+' / tentative '+r.run.attempt+' / '+r.run.event:'non attestée'),'',
  'Preuves techniques : '+r.passed+'/'+r.required+' · '+r.technicalStatus,'Revue indépendante : '+r.contradictoryReview,'',
  '| Preuve de recette | État |','|---|---|',...r.checks.map(c=>'| '+c.name+' | '+c.status+' |'),'',
  '| Domaine contradictoire | État |','|---|---|',...assessmentKinds.map(k=>'| '+k+' | '+(r.assessments?.find(x=>x.kind===k)?.status??'à qualifier et signer')+' |'),'',
  'Points bloquants restant à vérifier : état d’intégration de la PR, indépendance et mandat des examinateurs, mesures physiques, dossier des anomalies et décision explicite de l’autorité compétente.',
  'Les empreintes et signatures ne constituent ni preuve physique autonome ni décision de déploiement. Le portail reste public, gratuit, sans compte ni mot de passe.',''].join('\n');
}
function safeRead(root,name,max=MAX){
 const base=realpathSync(root),p=resolve(base,name),rel=relative(base,p);
 if(!rel||rel==='..'||rel.startsWith('..'+sep)||realpathSync(p)!==p)fail('PATH_BOUNDARY');
 const s=lstatSync(p);if(!s.isFile()||s.isSymbolicLink()||!s.size||s.size>max)fail('FILE_BOUNDARY');
 const b=readFileSync(p);if(b.length!==s.size)fail('FILE_CHANGED');return b;
}
function readExternal(p,max){
 const s=lstatSync(p);if(!s.isFile()||s.isSymbolicLink()||!s.size||s.size>max)fail('EXTERNAL_FILE');
 const b=readFileSync(p);if(b.length!==s.size)fail('EXTERNAL_FILE');return b;
}
function main(){
 const root=fileURLToPath(new URL('../../',import.meta.url)),base=resolve(root,'quality-results');
 let revision=null;
 try{if(realpathSync(execFileSync('git',['rev-parse','--show-toplevel'],{cwd:root,encoding:'utf8'}).trim())===realpathSync(root))revision=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();}catch{}
 const [cmd,...args]=process.argv.slice(2),run={run_id:process.env.GITHUB_RUN_ID,attempt:process.env.GITHUB_RUN_ATTEMPT,event:process.env.GITHUB_EVENT_NAME};
 if(cmd==='stamp'&&args.length===1&&jobs.includes(args[0])){
  const job=args[0],receipt=jobReceipt(revision,run,job,process.env.G40_JOB_STATUS);
  const dir=resolve(base,job==='business'?'full':job);mkdirSync(dir,{recursive:true});
  writeFileSync(resolve(dir,'g40-ci-job.json'),JSON.stringify(receipt,null,2)+'\n');return;
 }
 const reader=name=>safeRead(base,name);
 let result,manifest=null,stem='g40-collected';
 if(cmd==='collect'&&!args.length){
  ({report:result,manifest}=collectCounterReception({revision,run,needs:{quick:process.env.G40_QUICK_RESULT,business:process.env.G40_BUSINESS_RESULT,full:process.env.G40_FULL_RESULT},read:reader}));
 }else if(cmd==='verify'&&args.length===6){
  const [expected,manifestPath,manifestPin,policyPath,policyPin,assessmentDir]=args;
  if(revision!==expected)fail('CHECKOUT_REVISION');
  result=verifyCounterReception({revision,read:reader,manifestRaw:readExternal(manifestPath,MAX),manifestPin,policyRaw:readExternal(policyPath,65536),policyPin,
   readAssessment:name=>safeRead(assessmentDir,name,name.endsWith('.bin')?8*1024*1024:65536)});
  stem='g40-verified';
 }else fail('USAGE: stamp JOB | collect | verify REVISION MANIFEST PIN POLICY PIN ASSESSMENT_DIR');
 const out=resolve(base,'reception');mkdirSync(out,{recursive:true});
 if(manifest)writeFileSync(resolve(out,'g40-manifest.json'),JSON.stringify(manifest,null,2)+'\n');
 writeFileSync(resolve(out,stem+'.json'),JSON.stringify(result,null,2)+'\n');
 writeFileSync(resolve(out,stem+'.md'),counterMarkdown(result));
 console.log(counterMarkdown(result));
 if(result.technicalStatus==='incomplete')process.exitCode=1;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 try{main();}catch(e){console.error('G40 : réception refusée ; aucune autorisation.');process.exitCode=1;}
}
