import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,generateKeyPairSync,sign} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {qualityPlan} from '../quality/plan.mjs';
import {evidenceNames} from '../release/g39-reception.mjs';
import {jobReceipt,collectCounterReception,assessmentBytes,assessmentKinds,ciEvidenceNames} from '../release/g40-counter-reception.mjs';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
const digest=b=>createHash('sha256').update(b).digest('hex'),raw=x=>Buffer.from(JSON.stringify(x));
const revision='a'.repeat(40),run={run_id:'1234567890',attempt:'2',event:'push'},needs={quick:'success',business:'success',full:'success'},now=Date.parse('2026-12-30T00:00:00Z');
const runner=read('scripts/schema/run-business-rehearsal.mjs');
const criteria={
 ci_sql:['disposable_postgresql','rls','rollback','independent_ci'],build_browser:['typescript','build','browser','anonymous_access'],
 load:['representative_volume','latency','failure_recovery'],physical_worm:['retention_lock','overwrite_denied','delete_denied','independent_restore','retention_audit'],
 physical_multisite:['separate_sites','site_loss','network_loss','restore_integrity','rpo_rto_measurement','independent_observer'],
 security_review:['independent_reviewer','key_custody','incident_controls'],data_protection:['data_minimization','access_controls','retention_review'],
};
const role={ci_sql:'technical',build_browser:'technical',load:'technical',physical_worm:'infrastructure',physical_multisite:'infrastructure',security_review:'security',data_protection:'privacy'};
function ciFixture(){
 const m=new Map();
 for(const mode of ['quick','full'])m.set(mode+'/report.json',raw({revision,mode,verdict:mode==='quick'?'targeted-passed':'automated-passed',results:qualityPlan(mode).map(p=>({id:p.id,label:p.label,status:'passed',durationMs:1}))}));
 for(const n of evidenceNames.filter(n=>!n.endsWith('/report.json'))){
  const f=n.split('/')[1],x={revision,productionAccess:0,publication:'blocked',tableCount:100,rlsTables:100,physicalWorm:'not-qualified'};
  if(f.endsWith('-contract-ledger.json'))x.critical={remaining:0,newlyVisibleColumns:0};
  else{const line=runner.split('\n').find(s=>s.includes("save('"+f+"'"));assert.ok(line);
   for(const a of line.matchAll(/([A-Za-z_]\w*):'(passed|blocked|not-qualified)'/g))x[a[1]]=a[2];
   for(const a of line.matchAll(/([A-Za-z_]\w*):(\d+)(?=[,}])/g))x[a[1]]=Number(a[2]);}
  m.set(n,raw(x));
 }
 for(const j of Object.keys(needs))m.set(j+'/g40-ci-job.json',raw(jobReceipt(revision,run,j,'success')));
 return m;
}
const collect=(m,overrides={})=>collectCounterReception({revision,run,needs,read:n=>m.get(n),...overrides});
function reviewFixture(){
 const m=ciFixture(),manifestRaw=raw(collect(m).manifest),manifestPin=digest(manifestRaw),reviewers=[],keys=new Map(),proofs=new Map();
 for(const r of new Set(Object.values(role))){
  const k=generateKeyPairSync('ed25519'),assessor_sha256=digest(Buffer.from('synthetic independent '+r));
  reviewers.push({role:r,assessor_sha256,public_key_der:k.publicKey.export({type:'spki',format:'der'}).toString('base64')});keys.set(r,k.privateKey);
 }
 const policyRaw=raw({schema:'tkd365.g40.reviewer-policy.v1',reviewers}),policyPin=digest(policyRaw);
 function replace(kind,mutateEvidence=()=>{},mutateAttestation=()=>{},key=keys.get(role[kind])){
  const reviewer=reviewers.find(x=>x.role===role[kind]);
  const checks=criteria[kind].map(criterion=>{const path=kind+'/proofs/'+criterion+'.bin',bytes=Buffer.from('synthetic '+path);proofs.set(path,bytes);return {criterion,verdict:'passed',proof_sha256:digest(bytes)};});
  const e={schema:'tkd365.g38.external-evidence.v1',revision,kind,scope:'external_attestation',assessor_sha256:reviewer.assessor_sha256,
   checks,site_ids:kind==='physical_multisite'?['b'.repeat(64),'c'.repeat(64)]:[],measured_at:'2026-12-29T12:00:00Z'};
  mutateEvidence(e);const b=raw(e);proofs.set(kind+'/evidence.json',b);
  const a={schema:'tkd365.g40.assessment.v1',revision,manifest_sha256:manifestPin,kind,assessor_sha256:reviewer.assessor_sha256,evidence_sha256:digest(b),signed_at:'2026-12-29T13:00:00.000Z',verdict:'passed'};
  mutateAttestation(a);a.signature=sign(null,assessmentBytes(a),key).toString('base64');proofs.set(kind+'/attestation.json',raw(a));
 }
 for(const k of assessmentKinds)replace(k);
 const request={revision,read:n=>m.get(n),manifestRaw,manifestPin,policyRaw,policyPin,readAssessment:n=>proofs.get(n),now};
 return {m,proofs,request,replace,keys,reviewers};
}
import {prepareInstruction,inspectGithubObservation,instructionMarkdown} from '../release/g41-instruction.mjs';
const base='b'.repeat(40);
function observation(){
 const jobs=['Régression synthétique (Node)','Recette structurelle métier ciblée (sans publication)','Recette automatisée complète (sans publication)','G39/G40/G41 — dossier de réception provisoire'];
 const artifacts=['tkd365-quality-quick','tkd365-quality-full','tkd365-business-schema','tkd365-g39-g40-g41-reception'];
 return {schema:'tkd365.g41.github-observation.v1',repository:'csatkd/TKD365pro',observed_at:'2026-12-30T00:00:00Z',
  pr:{number:37,head_ref:'security/phase-23-registration-documents',head_sha:revision,base_ref:'main',base_sha:base,state:'open',merged:false,mergeable:true,mergeable_state:'clean'},
  run:{id:run.run_id,attempt:run.attempt,event:run.event,head_sha:revision,workflow_path:'.github/workflows/tkd365-quality.yml',status:'completed',conclusion:'success',completed_at:'2026-12-29T23:58:00Z'},
  jobs:jobs.map((name,i)=>({id:String(1000+i),name,status:'completed',conclusion:'success'})),
  artifacts:artifacts.map((name,i)=>({id:String(2000+i),name,digest:'sha256:'+digest(Buffer.from(name)),expired:false}))};
}
function obsArgs(o=observation()){const observationRaw=raw(o);return {observationRaw,observationPin:digest(observationRaw)};}
function prepare(f,opts={}){
 const {request:r}=f;return prepareInstruction({revision:r.revision,read:r.read,manifestRaw:r.manifestRaw,manifestPin:r.manifestPin,now:r.now,...opts});
}
const external=f=>({policyRaw:f.request.policyRaw,policyPin:f.request.policyPin,readAssessment:f.request.readAssessment});
test('CI draft matches all 43 raw G40 proofs but independent gates and formal decision remain open',()=>{
 const f=reviewFixture(),r=prepare(f,{manifestPin:null,run,needs});
 assert.equal(r.technical.passed,43);assert.equal(r.gaps[0].status,'closed-technical');
 assert.equal(r.observation.status,'not-provided');assert.equal(r.external.status,'not-provided');
 assert.equal(r.decision,'NO-GO');assert.equal(r.publicPortal,'public-free-no-account-no-password');
 assert.match(instructionMarkdown(r),/NO-GO/);
});
test('missing, tampered or other-attempt raw evidence cannot close technical issue',()=>{
 let f=reviewFixture();f.m.delete('full/g40-ci-job.json');
 assert.equal(prepare(f).technical.status,'incomplete');
 f=reviewFixture();assert.equal(prepare(f,{manifestPin:'0'.repeat(64)}).technical.status,'incomplete');
 assert.equal(prepare(f,{run:{...run,attempt:'3'},needs}).technical.status,'incomplete');
 const s=Buffer.concat([f.m.get('quick/report.json'),Buffer.from('\n')]);f.m.set('quick/report.json',s);
 assert.equal(prepare(f).technical.status,'incomplete');
});
test('externally pinned same-revision observation, exact completed run and all artifact metadata required',()=>{
 const f=reviewFixture(),r=prepare(f,obsArgs());
 assert.equal(r.observation.status,'complete-metadata-matched');assert.equal(r.observation.integration,'clean');
 assert.equal(r.gaps[2].status,'closed-observed');assert.equal(r.readiness,'not-ready-for-institutional-instruction');
 assert.equal(prepare(f,{manifestPin:null,...obsArgs()}).observation.status,'invalid-or-inconsistent');
 for(const mutate of [o=>o.pr.head_sha='d'.repeat(40),o=>o.pr.merged=true,o=>o.run.attempt='3',o=>o.run.workflow_path='.github/workflows/production.yml',
  o=>o.observed_at='2026-12-27T00:00:00Z',o=>o.run.completed_at='2026-12-30T00:10:00Z',o=>o.jobs[1].id=o.jobs[0].id,o=>o.artifacts[1].id=o.artifacts[0].id]){
  const o=observation();mutate(o);assert.equal(prepare(f,obsArgs(o)).observation.status,'invalid-or-inconsistent');
 }
});
test('dirty/blocked integration, failed run/job, expired artifact cannot be mistaken for clean complete reception',()=>{
 const f=reviewFixture();
 for(const state of ['dirty','blocked','unknown']){
  const o=observation();o.pr.mergeable_state=state;o.pr.mergeable=state!=='dirty';
  assert.equal(prepare(f,obsArgs(o)).gaps[2].status,'open');
 }
 for(const mutate of [o=>o.run.conclusion='failure',o=>o.jobs[0].conclusion='failure',o=>o.artifacts[0].expired=true]){
  const o=observation();mutate(o);assert.equal(prepare(f,obsArgs(o)).observation.status,'incomplete-or-expired');
 }
 const {observationRaw}=obsArgs();assert.throws(()=>inspectGithubObservation({revision,run,observationRaw,observationPin:'0'.repeat(64),now}),/INDEPENDENT_PIN/);
});
test('all seven external fixture attestations plus clean observed integration eligible for instruction, never authorize',()=>{
 const f=reviewFixture(),r=prepare(f,{...obsArgs(),externalReview:external(f)});
 assert.equal(r.external.domains.length,7);assert.equal(r.external.status,'signatures-and-proof-bytes-matched');
 assert.equal(r.readiness,'eligible-for-institutional-instruction');assert.equal(r.gaps[4].status,'institutional-review-required');
 assert.equal(r.institutionalDecision,'not-granted');assert.equal(r.publication,'blocked');assert.equal(r.decision,'NO-GO');
 assert.doesNotMatch(instructionMarkdown(r),/synthetic physical_worm/);
});
test('forged or missing external support and clean metadata do not allow instruction',()=>{
 const f=reviewFixture();f.proofs.delete('physical_multisite/proofs/restore_integrity.bin');
 let r=prepare(f,{...obsArgs(),externalReview:external(f)});
 assert.equal(r.external.status,'invalid-or-incomplete');assert.equal(r.readiness,'not-ready-for-institutional-instruction');
 const g=reviewFixture(),o=observation();o.pr.mergeable=false;o.pr.mergeable_state='dirty';
 r=prepare(g,{...obsArgs(o),externalReview:external(g)});
 assert.equal(r.readiness,'not-ready-for-institutional-instruction');assert.equal(r.external.status,'signatures-and-proof-bytes-matched');
});
test('CI adds G41 to same-run evidence without introducing any deployment or PR-write privileges',()=>{
 const y=read('.github/workflows/tkd365-quality.yml');
 assert.match(y,/G39\/G40\/G41 — dossier de réception provisoire/);assert.match(y,/g41-instruction\.mjs collect/);
 assert.match(y,/tkd365-g39-g40-g41-reception/);assert.doesNotMatch(y,/contents:\s*write|pull-requests:\s*write|pull_request_target|apply-supabase|supabase db/);
 const suites=qualityPlan('quick')[0].command;assert.ok(suites.some(x=>x.endsWith('phase393a-g41-instruction.test.mjs')));assert.ok(suites.some(x=>x.endsWith('ui-route-access.test.mjs')));
});
