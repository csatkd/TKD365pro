import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,generateKeyPairSync,sign} from 'node:crypto';
import {mkdtempSync,rmSync,readFileSync,writeFileSync,appendFileSync,symlinkSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
import {qualityPlan} from '../quality/plan.mjs';
import {evidenceNames,inspectReception} from '../release/g39-reception.mjs';
import {jobReceipt,collectCounterReception,ciEvidenceNames} from '../release/g40-counter-reception.mjs';
import {prepareInstruction} from '../release/g41-instruction.mjs';
import {recheckArchives} from '../release/g42-archive-recheck.mjs';
import {collectIntake,reviewIntake,submissionBytes,safeReader,domains} from '../release/g43-intake.mjs';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
const digest=b=>createHash('sha256').update(b).digest('hex'),raw=x=>Buffer.from(JSON.stringify(x));
const revision='a'.repeat(40),run={run_id:'1234567890',attempt:'2',event:'push'},needs={quick:'success',business:'success',full:'success'},now=Date.parse('2026-12-30T00:00:00Z');
const runner=read('scripts/schema/run-business-rehearsal.mjs');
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
const names={quick:'tkd365-quality-quick',full:'tkd365-quality-full',business:'tkd365-business-schema',reception:'tkd365-g39-g40-g41-reception'};
const zip=(path,entries)=>{
 const r=spawnSync('python3',['-I','-c',`import json,sys,zipfile,base64
with zipfile.ZipFile(sys.argv[1],"w",zipfile.ZIP_DEFLATED) as z:
 for k,b in json.load(sys.stdin): z.writestr(k,base64.b64decode(b))`,path],
 {input:JSON.stringify(entries.map(([k,v])=>[k,v.toString('base64')])),encoding:'utf8',timeout:10000});
 assert.equal(r.status,0,r.stderr);
};
function fixture(t,mutate=()=>{}){
 const dir=mkdtempSync(join(tmpdir(),'g42-fixture-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const m=ciFixture(),{report,manifest}=collect(m),manifestRaw=raw(manifest);
 assert.equal(report.passed,ciEvidenceNames.length);
 m.set('reception/g40-manifest.json',manifestRaw);
 m.set('reception/g40-collected.json',raw(report));
 m.set('reception/collected-report.json',raw(inspectReception({revision,read:n=>m.get(n)}).report));
 m.set('reception/g41-collect.json',raw(prepareInstruction({revision,read:n=>m.get(n),manifestRaw,run,needs,now})));
 const o=observation();
 const groups=Object.fromEntries(Object.keys(names).map(p=>[p,[...m].filter(([k])=>k.startsWith(p+'/')).map(([k,v])=>[k.split('/')[1],v])]));
 mutate(groups,o);
 for(const [prefix,entries] of Object.entries(groups)){
  const p=join(dir,names[prefix]+'.zip');zip(p,entries);
  o.artifacts.find(a=>a.name===names[prefix]).digest='sha256:'+digest(readFileSync(p));
 }
 const replay=(opts={})=>recheckArchives({revision,zipDir:dir,now,...obsArgs(o),...opts});
 return {dir,o,replay,manifestRaw,m};
}
// Every key, document, proof, timestamp and measurement below is an ephemeral
// synthetic unit-test fixture, never an independent attestation or real result.
const roles={ci_sql:'technical',build_browser:'technical',load:'technical',physical_worm:'infrastructure',physical_multisite:'infrastructure',security_review:'security',data_protection:'privacy'};
const checks={
 ci_sql:['disposable_postgresql','rls','rollback','independent_ci'],
 build_browser:['typescript','build','browser','anonymous_access'],
 load:['representative_volume','latency','failure_recovery'],
 physical_worm:['retention_lock','overwrite_denied','delete_denied','independent_restore','retention_audit'],
 physical_multisite:['separate_sites','site_loss','network_loss','restore_integrity','rpo_rto_measurement','independent_observer'],
 security_review:['independent_reviewer','key_custody','incident_controls'],
 data_protection:['data_minimization','access_controls','retention_review']
};
const extra={ci_sql:['role-isolation','rollback-boundary'],build_browser:['public-free-no-account','offline-replay','cpanel-vps-compatibility'],load:['threshold-comparison'],physical_worm:['authorized-isolated-exercise'],physical_multisite:['authorized-isolated-exercise'],security_review:['key-rotation-revocation','independent-review'],data_protection:['minor-privacy','guardian-mandate','public-data-minimization']};
function external(t,mutateObservation){
 const f=fixture(t,(_,o)=>mutateObservation?.(o)),manifestPin=digest(f.manifestRaw);
 const files=new Map(),reviewers=[],keys=new Map();
 const put=(n,b)=>{files.set(n,b);return digest(b);};
 for(const role of new Set(Object.values(roles))){
  const {privateKey,publicKey}=generateKeyPairSync('ed25519');keys.set(role,privateKey);
  reviewers.push({role,assessor_sha256:digest('synthetic/'+role),public_key_der:publicKey.export({type:'spki',format:'der'}).toString('base64'),mandate_sha256:put(role+'/mandate.bin',raw('synthetic mandate '+role)),valid_from:'2026-12-29T00:00:00Z',valid_until:'2026-12-31T00:00:00Z',revoked_at:null});
 }
 const policy={schema:'tkd365.g43.reviewer-policy.v1',revision,checked_at:'2026-12-29T23:59:00Z',expires_at:'2026-12-30T01:00:00Z',reviewers};
 const plan={schema:'tkd365.g43.exercise-plan.v1',revision,manifest_sha256:manifestPin,environment_sha256:digest('synthetic environment'),authorization_sha256:put('authorization.bin',raw('synthetic authorization')),approved_at:'2026-12-29T10:00:00Z',expires_at:'2026-12-30T01:00:00Z',scope:'authorized-isolated-reversible',data_classification:'synthetic-redacted',thresholds:{min_records:100,max_p95_ms:100,min_retention_days:30,max_rpo_seconds:0,max_rto_seconds:60}};
 const planPin=digest(raw(plan));
 function receipt(kind,mutate=()=>{},mutateEvidence=()=>{}){
  const role=roles[kind],assessor_sha256=reviewers.find(r=>r.role===role).assessor_sha256;
  const proof=(dir,criterion)=>({criterion,verdict:'passed',proof_sha256:put(kind+'/'+dir+'/'+criterion+'.bin',raw('synthetic '+kind+' '+criterion))});
  const e={schema:'tkd365.g38.external-evidence.v1',revision,kind,scope:'external_attestation',assessor_sha256,checks:checks[kind].map(c=>proof('proofs',c)),site_ids:kind==='physical_multisite'?[digest('site A'),digest('site B')]:[],measured_at:'2026-12-29T22:00:00Z'};
  mutateEvidence(e);
  const a={schema:'tkd365.g43.submission.v1',revision,manifest_sha256:manifestPin,plan_sha256:planPin,kind,assessor_sha256,evidence_sha256:put(kind+'/evidence.json',raw(e)),signed_at:'2026-12-29T23:00:00Z',verdict:'passed',additional:extra[kind].map(c=>proof('additional',c)),measurements:kind==='load'?{records:100,p95_ms:100}:kind==='physical_worm'?{retention_days:30}:kind==='physical_multisite'?{rpo_seconds:0,rto_seconds:60}:{}};
  mutate(a);a.signature=sign(null,submissionBytes(a),keys.get(role)).toString('base64');put(kind+'/submission.json',raw(a));
 }
 function runReview(overrides={}){
  const policyRaw=raw(policy),planRaw=raw(plan);
  return reviewIntake({revision,zipDir:f.dir,...obsArgs(f.o),policyRaw,policyPin:digest(policyRaw),planRaw,planPin:digest(planRaw),now,read:(n)=>{if(!files.has(n))throw Object.assign(Error('missing'),{code:'ENOENT'});return files.get(n);},...overrides});
 }
 return {f,files,receipt,runReview,policy,plan};
}
test('CI dossier is provisional, the canonical G40 evidence set and seven pending; missing proof blocks technical receipt',()=>{
 const m=ciFixture(),manifestRaw=raw(collect(m).manifest);
 const r=collectIntake({revision,read:n=>m.get(n),manifestRaw,run,needs});
 assert.equal(r.technical.passed,ciEvidenceNames.length);assert.equal(r.matched,0);assert.equal(r.domains.length,7);assert.equal(r.decision,'NO-GO');
 m.delete('quick/report.json');assert.equal(collectIntake({revision,read:n=>m.get(n),manifestRaw,run,needs}).technical.status,'incomplete');
});
test('incremental matched, pending, and signed adverse statuses do not inflate qualification',t=>{
 const x=external(t);x.receipt('ci_sql');x.receipt('load',a=>{a.measurements.p95_ms=101;a.verdict='failed';});
 const r=x.runReview();assert.equal(r.matched,1);assert.equal(r.received,2);assert.equal(r.domains.find(d=>d.kind==='load').status,'signed-adverse');assert.equal(r.readiness,'not-ready');
});
test('all seven synthetic signatures and supports match, but even clean PR never yields GO',t=>{
 const x=external(t);for(const d of domains)x.receipt(d);
 const r=x.runReview();assert.equal(r.matched,7);assert.equal(r.readiness,'eligible-for-institutional-instruction');assert.equal(r.physicalQualification,'not-determined');assert.equal(r.institutionalDecision,'not-granted');assert.equal(r.decision,'NO-GO');assert.equal(r.publicPortal,'public-free-no-account-no-password');
});
test('conflicted integration blocks instruction even with all matching synthetic signatures',t=>{
 const x=external(t,o=>{o.pr.mergeable=false;o.pr.mergeable_state='dirty';});for(const d of domains)x.receipt(d);
 const r=x.runReview();assert.equal(r.matched,7);assert.equal(r.observation.integration,'conflict');assert.equal(r.readiness,'not-ready');
});
test('wrong candidate, plan or signature and missing support reject independently',t=>{
 const x=external(t);x.receipt('ci_sql',a=>{a.revision='f'.repeat(40);});x.receipt('build_browser',a=>{a.plan_sha256='f'.repeat(64);});x.receipt('load');x.receipt('physical_worm');x.receipt('data_protection');
 x.files.delete('load/proofs/latency.bin');x.files.set('physical_worm/proofs/retention_lock.bin',raw('changed'));
 const n='data_protection/submission.json',a=JSON.parse(x.files.get(n));a.signature=Buffer.alloc(64).toString('base64');x.files.set(n,raw(a));
 const r=x.runReview();assert.equal(r.matched,0);assert.equal(r.domains.filter(d=>d.status==='invalid-or-incomplete').length,5);
});
test('revoked reviewer quarantines only their domains; duplicate key or stale policy refuses dossier',t=>{
 const x=external(t);x.receipt('ci_sql');x.receipt('security_review');
 x.policy.reviewers.find(r=>r.role==='technical').revoked_at='2026-12-29T23:30:00Z';
 let r=x.runReview();assert.equal(r.matched,1);assert.equal(r.domains.find(d=>d.kind==='ci_sql').status,'invalid-or-incomplete');
 x.policy.reviewers[1].public_key_der=x.policy.reviewers[0].public_key_der;assert.throws(()=>x.runReview(),/REVIEWER_KEY/);
 x.policy.checked_at='2026-12-28T00:00:00Z';assert.throws(()=>x.runReview(),/POLICY/);
});
test('measurements cannot claim a pass below thresholds; lab scope, same sites and early measurement fail',t=>{
 const x=external(t);x.receipt('load',a=>{a.measurements.records=99;});x.receipt('physical_worm',()=>{},e=>{e.scope='laboratory';});x.receipt('physical_multisite',()=>{},e=>{e.site_ids[1]=e.site_ids[0];});x.receipt('security_review',()=>{},e=>{e.measured_at='2026-12-29T09:00:00Z';});
 const r=x.runReview();assert.equal(r.matched,0);assert.equal(r.domains.filter(d=>d.status==='invalid-or-incomplete').length,4);
});
test('missing authorization, unpinned policy, inappropriate plan and stale observation refuse intake',t=>{
 const x=external(t);x.files.delete('authorization.bin');assert.throws(()=>x.runReview(),/missing/);
 assert.throws(()=>x.runReview({policyPin:'0'.repeat(64)}),/PIN/);
 x.plan.data_classification='real-minors';assert.throws(()=>x.runReview(),/PLAN/);
 assert.throws(()=>x.runReview({now:now+48*3600000}),/OBSERVATION_SCOPE/);
});
test('archive bytes tampered before any private intake, and mandate/extra proof cannot be substituted',t=>{
 const x=external(t);x.receipt('data_protection');x.files.set('privacy/mandate.bin',raw('incorrect'));assert.equal(x.runReview().matched,0);
 x.files.delete('data_protection/additional/minor-privacy.bin');assert.equal(x.runReview().matched,0);
 appendFileSync(join(x.f.dir,names.quick+'.zip'),'tamper');assert.throws(()=>x.runReview(),/ZIP_INTEGRITY/);
});
test('bounded reader refuses traversal, symbolic link and excess bytes',t=>{
 const dir=mkdtempSync(join(tmpdir(),'g43-reader-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 writeFileSync(join(dir,'ok'),Buffer.from('abc'));symlinkSync(join(dir,'ok'),join(dir,'link'));mkdirSync(join(dir,'nested'));symlinkSync(dir,join(dir,'nested','link'));
 const r=safeReader(dir);assert.equal(r('ok',3).toString(),'abc');assert.throws(()=>r('ok',2),/FILE/);assert.throws(()=>r('link',3),/PATH/);assert.throws(()=>r('nested/link/ok',3),/PATH/);assert.throws(()=>r('../',3),/PATH/);
});
