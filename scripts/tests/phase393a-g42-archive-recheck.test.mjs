import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtempSync,rmSync,readFileSync,writeFileSync,appendFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
import {qualityPlan} from '../quality/plan.mjs';
import {evidenceNames,inspectReception} from '../release/g39-reception.mjs';
import {jobReceipt,collectCounterReception,ciEvidenceNames} from '../release/g40-counter-reception.mjs';
import {prepareInstruction} from '../release/g41-instruction.mjs';
import {recheckArchives} from '../release/g42-archive-recheck.mjs';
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
 return {dir,o,replay};
}
test('four archives and all current synthetic proofs replay; three receipts reconstructed, conflict remains NO-GO',t=>{
 const f=fixture(t,(_,o)=>{o.pr.mergeable=false;o.pr.mergeable_state='dirty';});
 const r=f.replay();assert.deepEqual(r.archiveIntegrity,{passed:4,required:4});
 assert.deepEqual(r.contentIntegrity,{passed:ciEvidenceNames.length,required:ciEvidenceNames.length});assert.equal(r.reconstructedReceipts,3);
 assert.equal(r.integrationAtObservation,'conflict');assert.equal(r.decision,'NO-GO');assert.equal(r.publicPortal,'public-free-no-account-no-password');
});
test('changed archive bytes rejected before extraction',t=>{
 const f=fixture(t);appendFileSync(join(f.dir,names.quick+'.zip'),'tamper');
 assert.throws(()=>f.replay(),/ZIP_INTEGRITY/);
});
test('unsafe unused path and duplicate casefold entry rejected',t=>{
 for(const n of ['../escape.json','REPORT.JSON','/absolute.json','a\\bad.json']){
  const f=fixture(t,g=>g.quick.push([n,raw({})]));
  assert.throws(()=>f.replay(),/ZIP_INTEGRITY/);
 }
});
test('missing proof and rehashed archive with changed proof rejected',t=>{
 let f=fixture(t,g=>g.quick.shift());assert.throws(()=>f.replay(),/ZIP_INTEGRITY/);
 f=fixture(t,g=>{const e=g.quick.find(([n])=>n==='report.json');e[1]=Buffer.concat([e[1],Buffer.from('\n')]);});
 assert.throws(()=>f.replay(),/RAW_PROOFS/);
});
test('rehashed archive with misleading G41 receipt rejected',t=>{
 const f=fixture(t,g=>{const e=g.reception.find(([n])=>n==='g41-collect.json');e[1]=raw({...JSON.parse(e[1]),decision:'GO'});});
 assert.throws(()=>f.replay(),/G41_RECEIPT/);
});
test('wrong revision, pin or stale live observation denied; historical replay explicitly labelled',t=>{
 const f=fixture(t);
 assert.throws(()=>f.replay({revision:'f'.repeat(40)}),/PR_SCOPE/);
 assert.throws(()=>f.replay({observationPin:'0'.repeat(64)}),/OBSERVATION_PIN/);
 assert.throws(()=>f.replay({now:now+48*3600000}),/OBSERVATION_SCOPE/);
 const r=f.replay({now:now+48*3600000,historical:true});assert.equal(r.mode,'historical-replay');assert.equal(r.decision,'NO-GO');
});
test('clean observation is not physical qualification or institutional authorization',t=>{
 const r=fixture(t).replay();assert.equal(r.integrationAtObservation,'clean');
 assert.equal(r.institutionalDecision,'not-granted');assert.equal(r.externalAttestations,'not-provided');assert.equal(r.publication,'blocked');
});
