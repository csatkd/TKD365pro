import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,generateKeyPairSync,sign} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {qualityPlan} from '../quality/plan.mjs';
import {evidenceNames} from '../release/g39-reception.mjs';
import {jobReceipt,collectCounterReception,verifyCounterReception,assessmentBytes,assessmentKinds,ciEvidenceNames,counterMarkdown} from '../release/g40-counter-reception.mjs';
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
test('same revision, run, attempt, successful job receipts and all 21 G39 proofs required',()=>{
 const m=ciFixture(),{report}=collect(m);
 assert.equal(report.passed,24);assert.equal(ciEvidenceNames.length,24);assert.equal(report.required,ciEvidenceNames.length);assert.equal(report.technicalStatus,'same-run-automated-evidence-collected');
 assert.equal(report.decision,'NO-GO');assert.equal(report.contradictoryReview,'not-qualified');
 m.set('business/g40-ci-job.json',raw(jobReceipt(revision,{...run,attempt:'1'},'business','success')));
 assert.equal(collect(m).report.technicalStatus,'incomplete');
});
test('missing provenance, wrong event, wrong revision and skipped or failed job deny receipt even with reports intact',()=>{
 for(const [file,change] of [['quick/g40-ci-job.json',r=>r.revision='b'.repeat(40)],['full/g40-ci-job.json',r=>r.run.event='workflow_dispatch'],
  ['business/g40-ci-job.json',r=>r.status='failure'],['quick/g40-ci-job.json',r=>r.job='full']]){
  const m=ciFixture(),r=JSON.parse(m.get(file));change(r);m.set(file,raw(r));assert.equal(collect(m).report.technicalStatus,'incomplete');
 }
 assert.equal(collect(ciFixture(),{needs:{...needs,full:'skipped'}}).report.technicalStatus,'incomplete');
 const m=ciFixture();m.delete('full/g40-ci-job.json');assert.equal(collect(m).report.technicalStatus,'incomplete');
 assert.throws(()=>jobReceipt(revision,{...run,event:'pull_request_target'},'full','success'),/CI_JOB_CONTEXT/);
});
test('workflow push triggers only dedicated candidate independent jobs, exact SHA and no publication privileges',()=>{
 const y=read('.github/workflows/tkd365-quality.yml');
 assert.match(y,/push:\s*branches:\s*- security\/phase-23-registration-documents/);
 assert.doesNotMatch(y,/pull_request_target|contents:\s*write|apply-supabase|supabase db|needs: synthetic-regression/);
 for(const j of ['quick','business','full'])assert.match(y,new RegExp('stamp '+j));
 assert.match(y,/G40_FULL_RESULT: \$\{\{ needs\.complete-quality\.result \}\}/);
 assert.match(y,/stamp full/);
 assert.match(read('scripts/release/g40-counter-reception.mjs'),/resolve\(base,job\)/);
 assert.match(read('scripts/release/g40-counter-reception.mjs'),/g40-ci-job\.json/);
});
test('seven real Ed25519 fixture attestations with four distinct pinned keys and exact supporting proof bytes still NO-GO',()=>{
 const f=reviewFixture(),r=verifyCounterReception(f.request);
 assert.equal(r.assessments.length,7);assert.equal(r.contradictoryReview,'eligible-for-institutional-review');
 assert.equal(r.decision,'NO-GO');assert.equal(r.publication,'blocked');assert.equal(r.institutionalDecision,'not-granted');
 assert.match(counterMarkdown(r),/NO-GO/);assert.doesNotMatch(counterMarkdown(r),/synthetic physical_worm/);
});
test('independent manifest and reviewer policy pins, complete entries and byte-exact CI reports are mandatory',()=>{
 let f=reviewFixture();
 assert.throws(()=>verifyCounterReception({...f.request,manifestPin:'0'.repeat(64)}),/EXTERNAL_PIN/);
 assert.throws(()=>verifyCounterReception({...f.request,policyPin:'0'.repeat(64)}),/EXTERNAL_PIN/);
 f.m.set('quick/report.json',Buffer.concat([f.m.get('quick/report.json'),Buffer.from('\n')]));
 assert.throws(()=>verifyCounterReception(f.request),/CI_EVIDENCE_INCOMPLETE/);
 f=reviewFixture();const manifest=JSON.parse(f.request.manifestRaw);manifest.entries[1]=manifest.entries[0];const b=raw(manifest);
 assert.throws(()=>verifyCounterReception({...f.request,manifestRaw:b,manifestPin:digest(b)}),/CI_EVIDENCE_INCOMPLETE/);
});
test('role separation refuses duplicate key or identity and unauthorized signature',()=>{
 for(const field of ['assessor_sha256','public_key_der']){
  const f=reviewFixture(),p=JSON.parse(f.request.policyRaw);p.reviewers[1][field]=p.reviewers[0][field];const b=raw(p);
  assert.throws(()=>verifyCounterReception({...f.request,policyRaw:b,policyPin:digest(b)}),/REVIEWER_/);
 }
 const f=reviewFixture();f.replace('physical_worm',()=>{},()=>{},f.keys.get('technical'));
 assert.throws(()=>verifyCounterReception(f.request),/REVIEW_SIGNATURE/);
});
test('failed/laboratory/stale claims, substituted revision, missing or tampered supporting byte evidence fail closed',()=>{
 for(const bad of [
  f=>f.replace('physical_worm',e=>e.scope='laboratory'),
  f=>f.replace('security_review',e=>e.checks[0].verdict='failed'),
  f=>f.replace('data_protection',e=>e.measured_at='2026-10-01T12:00:00Z'),
  f=>f.replace('ci_sql',()=>{},a=>a.revision='b'.repeat(40)),
  f=>f.replace('build_browser',()=>{},a=>a.signed_at='2027-01-20T00:00:00.000Z'),
  f=>f.proofs.delete('load/proofs/latency.bin'),
  f=>f.proofs.set('load/proofs/latency.bin',Buffer.from('tampered')),
 ]){const f=reviewFixture();bad(f);assert.throws(()=>verifyCounterReception(f.request),/EXTERNAL_EVIDENCE|REVIEW_SIGNATURE|EVIDENCE_SIZE|SUPPORTING_PROOF/);}
});
