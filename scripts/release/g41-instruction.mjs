// G41: dossier d'instruction contradictoire, not a publication or release authority.
// Reuse G40's raw-evidence and signature verifier. No network or private keys.
import {createHash} from 'node:crypto';
import {readFileSync,lstatSync,realpathSync,mkdirSync,writeFileSync} from 'node:fs';
import {resolve,relative,sep} from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {collectCounterReception,verifyCounterReception,ciEvidenceNames,assessmentKinds} from './g40-counter-reception.mjs';

const digest=b=>createHash('sha256').update(b).digest('hex');
const sha=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const rev=v=>typeof v==='string'&&/^[a-f0-9]{40}$/.test(v);
const id=v=>typeof v==='string'&&/^[1-9][0-9]{0,19}$/.test(v);
const exact=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const parse=b=>JSON.parse(b.toString('utf8'));
const fail=code=>{throw Error(code);};
const MAX=2*1024*1024;
const repository='csatkd/TKD365pro',branch='security/phase-23-registration-documents';
const jobNames=['Régression synthétique (Node)','Recette structurelle métier ciblée (sans publication)','Recette automatisée complète (sans publication)','G39/G40/G41 — dossier de réception provisoire'];
const artifactNames=['tkd365-quality-quick','tkd365-quality-full','tkd365-business-schema','tkd365-g39-g40-g41-reception'];
const utc=v=>typeof v==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v.replace(/Z$/,v.includes('.')?'Z':'.000Z');
function pinned(b,pin,max=MAX){
 if(!Buffer.isBuffer(b)||!b.length||b.length>max||!sha(pin)||digest(b)!==pin)fail('INDEPENDENT_PIN');return parse(b);
}
function validRun(r){return exact(r,['run_id','attempt','event'])&&id(r.run_id)&&id(r.attempt)&&['push','pull_request','workflow_dispatch'].includes(r.event);}
const conclusions=['success','failure','cancelled','skipped','neutral','timed_out','action_required','startup_failure','stale'];

// Curated metadata obtained independently from authenticated GitHub API reads.
// A pin binds bytes supplied by the reviewer; does not constitute GitHub signature.
export function inspectGithubObservation({revision,run,observationRaw,observationPin,now=Date.now()}){
 if(!rev(revision)||!validRun(run)||!Number.isFinite(now))fail('OBSERVATION_CONTEXT');
 const o=pinned(observationRaw,observationPin,65536);
 if(!exact(o,['schema','repository','observed_at','pr','run','jobs','artifacts'])||o.schema!=='tkd365.g41.github-observation.v1'||o.repository!==repository
  ||!utc(o.observed_at)||Date.parse(o.observed_at)>now+300000||Date.parse(o.observed_at)<now-24*3600000)fail('OBSERVATION_SCOPE');
 const p=o.pr,r=o.run;
 if(!exact(p,['number','head_ref','head_sha','base_ref','base_sha','state','merged','mergeable','mergeable_state'])||p.number!==37||p.head_ref!==branch||p.head_sha!==revision
  ||p.base_ref!=='main'||!rev(p.base_sha)||p.state!=='open'||p.merged!==false||typeof p.mergeable!=='boolean'||!['clean','dirty','blocked','unstable','behind','has_hooks','unknown','draft'].includes(p.mergeable_state))fail('PR_SCOPE');
 if(!exact(r,['id','attempt','event','head_sha','workflow_path','status','conclusion','completed_at'])||r.id!==run.run_id||r.attempt!==run.attempt||r.event!==run.event||r.head_sha!==revision
  ||r.workflow_path!=='.github/workflows/tkd365-quality.yml'||r.status!=='completed'||!conclusions.includes(r.conclusion)||!utc(r.completed_at)||Date.parse(r.completed_at)>Date.parse(o.observed_at))fail('RUN_SCOPE');
 if(!Array.isArray(o.jobs)||o.jobs.length!==jobNames.length||!Array.isArray(o.artifacts)||o.artifacts.length!==artifactNames.length)fail('OBSERVATION_COVERAGE');
 const jnames=new Set(),jids=new Set(),anames=new Set(),aids=new Set();
 for(const j of o.jobs){
  if(!exact(j,['id','name','status','conclusion'])||!id(j.id)||jids.has(j.id)||!jobNames.includes(j.name)||jnames.has(j.name)||j.status!=='completed'||!conclusions.includes(j.conclusion))fail('JOB_SCOPE');
  jids.add(j.id);jnames.add(j.name);
 }
 for(const a of o.artifacts){
  if(!exact(a,['id','name','digest','expired'])||!id(a.id)||aids.has(a.id)||!artifactNames.includes(a.name)||anames.has(a.name)||typeof a.expired!=='boolean'||typeof a.digest!=='string'||!/^sha256:[a-f0-9]{64}$/.test(a.digest))fail('ARTIFACT_SCOPE');
  aids.add(a.id);anames.add(a.name);
 }
 const runOk=r.conclusion==='success'&&o.jobs.every(j=>j.conclusion==='success')&&o.artifacts.every(a=>!a.expired);
 // A mergeable but protected/unstable PR is not an integration-ready PR. An
 // unknown state or dirty/no mergeable status never closes the integration gap.
 const integration=p.mergeable&&p.mergeable_state==='clean'?'clean':p.mergeable===false||p.mergeable_state==='dirty'?'conflict':'blocked-or-unknown';
 return {status:runOk?'complete-metadata-matched':'incomplete-or-expired',integration,observation_sha256:observationPin,base_sha:p.base_sha,
  observed_at:o.observed_at,run_id:run.run_id,attempt:run.attempt,artifacts:o.artifacts.map(a=>({id:a.id,name:a.name,digest:a.digest,expired:a.expired}))};
}
function sameRun(a,b){return validRun(a)&&validRun(b)&&a.run_id===b.run_id&&a.attempt===b.attempt&&a.event===b.event;}
export function prepareInstruction({revision,read,manifestRaw=null,manifestPin=null,run=null,needs=null,observationRaw=null,observationPin=null,externalReview=null,now=Date.now()}){
 let manifest=null,technical=null,independent=false;
 try{
  if(manifestRaw!==null){
   const mPin=manifestPin??digest(manifestRaw);
   manifest=pinned(manifestRaw,mPin);independent=manifestPin!==null;
   if(manifest.revision!==revision||!validRun(manifest.run)||run!==null&&!sameRun(run,manifest.run))fail('G40_MANIFEST_SCOPE');
   const result=collectCounterReception({revision,run:run??manifest.run,needs:needs??manifest.needs,read,expectedManifest:manifest});
   if(result.report.manifestMatch)technical=result.report;
  }
 }catch{}
 const technicalOk=technical?.technicalStatus==='same-run-automated-evidence-collected'&&technical.passed===ciEvidenceNames.length;
 let observation={status:'not-provided',integration:'not-observed'};
 if(observationRaw!==null||observationPin!==null){
  try{
   if(!technicalOk||!independent)fail('TECHNICAL_PIN_REQUIRED');
   observation=inspectGithubObservation({revision,run:technical.run,observationRaw,observationPin,now});
  }catch{observation={status:'invalid-or-inconsistent',integration:'not-observed'};}
 }
 let external={status:'not-provided',domains:assessmentKinds.map(kind=>({kind,status:'pending'}))};
 if(externalReview!==null){
  try{
   if(!technicalOk||!independent)fail('TECHNICAL_PIN_REQUIRED');
   const r=verifyCounterReception({revision,read,manifestRaw,manifestPin,policyRaw:externalReview.policyRaw,policyPin:externalReview.policyPin,readAssessment:externalReview.readAssessment,now});
   if(r.contradictoryReview!=='eligible-for-institutional-review'||r.assessments.length!==assessmentKinds.length)fail('EXTERNAL_REVIEW');
   external={status:'signatures-and-proof-bytes-matched',policy_sha256:r.policy_sha256,
    domains:r.assessments.map(a=>({kind:a.kind,status:a.status,evidence_sha256:a.evidence_sha256,attestation_sha256:a.attestation_sha256}))};
  }catch{external={status:'invalid-or-incomplete',domains:assessmentKinds.map(kind=>({kind,status:'unqualified'}))};}
 }
 const gaps=[
  {id:'G41-Q01',label:'Recette technique G40 (43 preuves, même exécution)',status:technicalOk?'closed-technical':'open'},
  {id:'G41-Q02',label:'Observation indépendante du run GitHub et des artefacts',status:observation.status==='complete-metadata-matched'?'matched-metadata':'open'},
  {id:'G41-Q03',label:'Intégration PR sans conflit ni blocage',status:observation.integration==='clean'?'closed-observed':'open'},
  {id:'G41-Q04',label:'Sept attestations indépendantes et supports exacts',status:external.status==='signatures-and-proof-bytes-matched'?'matched-external-bytes':'open'},
  {id:'G41-Q05',label:'Mandats, indépendance, mesures physiques et procès-verbal à valider par la Fédération',status:'institutional-review-required'},
  {id:'G41-Q06',label:'Décision institutionnelle formelle distincte et autorisation de mise en service',status:'not-granted'},
 ];
 const eligible=technicalOk&&independent&&observation.status==='complete-metadata-matched'&&observation.integration==='clean'&&external.status==='signatures-and-proof-bytes-matched';
 return {schema:'tkd365.g41.instruction.v1',repository,revision:rev(revision)?revision:null,run:technical?.run??null,
  technical:{passed:technical?.passed??0,required:ciEvidenceNames.length,status:technicalOk?'same-run-automated-evidence-collected':'incomplete',manifest_sha256:technicalOk?digest(manifestRaw):null,pin_source:independent?'externally-provided':'collected-unattested'},
  observation,external,gaps,readiness:eligible?'eligible-for-institutional-instruction':'not-ready-for-institutional-instruction',
  decision:'NO-GO',publication:'blocked',institutionalDecision:'not-granted',productionAccess:0,
  publicPortal:'public-free-no-account-no-password'};
}
export function instructionMarkdown(r){
 return ['# TKD365 Pro — G41 : dossier contradictoire de réception','',
  '**NO-GO — autorisation institutionnelle non accordée.**','',
  'Révision : '+(r.revision??'non vérifiée'),'Recette technique : '+r.technical.passed+'/'+r.technical.required+' · '+r.technical.status,
  'Observation GitHub : '+r.observation.status+' · intégration : '+r.observation.integration,
  'Attestations : '+r.external.status,'État d’instruction : '+r.readiness,'',
  '| Référence | Point de contrôle | État |','|---|---|---|',...r.gaps.map(g=>'| '+g.id+' | '+g.label+' | '+g.status+' |'),'',
  '| Domaine contradictoire | État |','|---|---|',...r.external.domains.map(d=>'| '+d.kind+' | '+d.status+' |'),'',
  'Le contrôle de métadonnées et d’empreintes n’est pas une signature GitHub; l’examinateur doit confirmer l’origine via l’API authentifiée. Les digests ZIP sont recensés, non une vérification automatique des ZIP.',
  'Les signatures et octets ne prouvent pas la réalité des infrastructures ni le mandat des signataires. La Fédération doit instruire les preuves physiques et les mandats, traiter les écarts et prononcer une décision distincte.',
  'Portail citoyen public, gratuit, sans compte ni mot de passe; aucun accès production, déploiement, migration ou fusion.',''].join('\n');
}
function safeRead(root,name,max=MAX){
 const base=realpathSync(root),p=resolve(base,name),rel=relative(base,p);
 if(!rel||rel==='..'||rel.startsWith('..'+sep)||realpathSync(p)!==p)fail('PATH_BOUNDARY');
 const s=lstatSync(p);if(!s.isFile()||s.isSymbolicLink()||!s.size||s.size>max)fail('FILE_BOUNDARY');
 const b=readFileSync(p);if(b.length!==s.size)fail('FILE_CHANGED');return b;
}
function externalFile(p,max=MAX){
 const s=lstatSync(p);if(!s.isFile()||s.isSymbolicLink()||!s.size||s.size>max)fail('EXTERNAL_FILE');
 const b=readFileSync(p);if(b.length!==s.size)fail('EXTERNAL_FILE');return b;
}
function main(){
 const root=fileURLToPath(new URL('../../',import.meta.url)),base=resolve(root,'quality-results'),out=resolve(base,'reception');
 let revision=null;
 try{if(realpathSync(execFileSync('git',['rev-parse','--show-toplevel'],{cwd:root,encoding:'utf8'}).trim())===realpathSync(root))revision=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();}catch{}
 const [cmd,...a]=process.argv.slice(2),read=n=>safeRead(base,n);let result;
 if(cmd==='collect'&&!a.length){
  let manifestRaw=null;try{manifestRaw=safeRead(base,'reception/g40-manifest.json');}catch{}
  const run={run_id:process.env.GITHUB_RUN_ID,attempt:process.env.GITHUB_RUN_ATTEMPT,event:process.env.GITHUB_EVENT_NAME};
  const needs={quick:process.env.G40_QUICK_RESULT,business:process.env.G40_BUSINESS_RESULT,full:process.env.G40_FULL_RESULT};
  result=prepareInstruction({revision,read,manifestRaw,run,needs});
 }else if((cmd==='prepare'&&a.length===5)||(cmd==='review'&&a.length===8)){
  const [expected,manifestPath,manifestPin,observationPath,observationPin,policyPath,policyPin,assessmentDir]=a;
  if(revision!==expected||!sha(manifestPin)||!sha(observationPin))fail('CHECKOUT_REVISION_OR_PIN');
  const externalReview=cmd==='review'?{policyRaw:externalFile(policyPath,65536),policyPin,readAssessment:n=>safeRead(assessmentDir,n,n.endsWith('.bin')?8*1024*1024:65536)}:null;
  result=prepareInstruction({revision,read,manifestRaw:externalFile(manifestPath),manifestPin,observationRaw:externalFile(observationPath,65536),observationPin,externalReview});
 }else fail('USAGE: collect | prepare SHA MANIFEST PIN OBSERVATION PIN | review SHA MANIFEST PIN OBSERVATION PIN POLICY PIN ASSESSMENT_DIR');
 mkdirSync(out,{recursive:true});const stem='g41-'+cmd;
 writeFileSync(resolve(out,stem+'.json'),JSON.stringify(result,null,2)+'\n');writeFileSync(resolve(out,stem+'.md'),instructionMarkdown(result));console.log(instructionMarkdown(result));
 if(result.technical.status==='incomplete'||(cmd!=='collect'&&result.observation.status!=='complete-metadata-matched')||(cmd==='review'&&result.readiness!=='eligible-for-institutional-instruction'))process.exitCode=1;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 try{main();}catch{console.error('G41 : instruction impossible ; aucune autorisation.');process.exitCode=1;}
}
