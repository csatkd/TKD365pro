import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp,mkdir,writeFile,readFile,rm,symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { qualityPlan } from '../quality/plan.mjs';
import { demoScenes } from '../demo/demo-sandbox.mjs';
import { institutionalChecks,emptyInstitutionalRegister,reviewInstitutionalRegister,validateDemoEvidence,loadDemoEvidence,writeInstitutionalPacket,outsideCheckout } from '../release/institutional-rehearsal.mjs';
const revision='a'.repeat(40),evidenceId='b'.repeat(64),now=Date.parse('2026-12-28T14:00:00.000Z');
const when=n=>new Date(now-n*1000).toISOString();
const options={revision,evidenceId,now};
const empty=()=>emptyInstitutionalRegister(revision,evidenceId);
const complete=()=>({...empty(),results:institutionalChecks.map(c=>({check:c.id,status:'passed',observedAt:when(0),reviewerRole:c.role,incident:null}))});
const open=(id='OBS-001',check='SAFETY',category='isolation')=>({id,check,category,state:'open',detectedAt:when(30),resolvedAt:null,retestedAt:null,ownerRole:null,reviewerRole:null});
const closed=()=>({...open(),state:'closed',resolvedAt:when(20),retestedAt:when(10),ownerRole:'technical',reviewerRole:'privacy'});
const verify=r=>reviewInstitutionalRegister(r,options);
const evidence=()=>{
 const plan=qualityPlan('full'),quality={revision,mode:'full',verdict:'automated-passed',results:plan.map(s=>({id:s.id,status:'passed'}))};
 const results=[...demoScenes.map(s=>({scene:s.id,viewport:'desktop'})),{scene:'supervision',viewport:'mobile'}].map(c=>({...c,capture:c.scene+'-'+c.viewport+'.png',blockedWrite:true,readOnly:true}));
 return {quality,demo:{revision,scope:'loopback-fixture-read-only',status:'local-demo-verified',capturesDirectory:'phase31-demo-Ab123Z',results,serverReadOnly:true,offlineReconnection:true,externalServices:'not-connected',publication:'blocked',realDataPilot:'blocked'}};
};
test('twelve distinct criteria; all blanks remain unobserved',()=>{
 const r=verify(empty());assert.equal(institutionalChecks.length,12);assert.equal(new Set(institutionalChecks.map(c=>c.id)).size,12);
 assert.equal(r.status,'review-incomplete');assert.ok(r.checks.every(c=>c.status==='pending'));assert.equal(r.publication,'blocked');
});
test('all declarations still require human review and block real pilot and staging',()=>{
 const r=verify(complete());assert.equal(r.status,'ready-for-human-review');assert.equal(r.humanVerification,'required');assert.equal(r.stagingApproval,'not-granted');assert.equal(r.realDataPilot,'blocked');
});
test('wrong revision, evidence, extra fields, wrong role, duplicate and omitted criteria fail closed',()=>{
 for(const mutate of [r=>r.revision='c'.repeat(40),r=>r.evidenceId='d'.repeat(64),r=>r.name='private',r=>r.results[0].reviewerRole='public',r=>r.results[1]=r.results[0],r=>r.results.pop(),r=>r.publication='approved',r=>r.results[0].observedAt=when(-1)]){
  const r=complete();mutate(r);assert.equal(verify(r).status,'invalid-register');
 }
});
test('not observed cannot pass; failed result requires linked valid incident',()=>{
 const r=complete();r.results[0]={...empty().results[0],status:'not-observed'};assert.equal(verify(r).status,'review-incomplete');
 r.results[0]={...complete().results[0],status:'failed'};assert.equal(verify(r).status,'invalid-register');
 r.incidents=[open()];r.results[0].incident='OBS-001';assert.equal(verify(r).status,'critical-stop');
});
test('open isolation/access critical even if checklist claims passed',()=>{
 const r=complete();r.incidents=[open()];const x=verify(r);assert.equal(x.status,'critical-stop');assert.equal(x.incidents.open.P1,1);
});
test('open P2 and P3 impede review; category cannot understate access or critical isolation',()=>{
 const r=complete();r.incidents=[open('OBS-001','RECONNECT','continuity'),open('OBS-002','MOBILE','display')];assert.equal(verify(r).status,'review-incomplete');
 r.incidents=[open('OBS-001','PSS_FED','workflow')];assert.equal(verify(r).status,'invalid-register');
 r.incidents=[open('OBS-001','PSS_FED','display')];r.results=institutionalChecks.map(c=>c.id==='PSS_FED'?{check:c.id,status:'failed',observedAt:when(0),reviewerRole:c.role,incident:'OBS-001'}:complete().results.find(x=>x.check===c.id));assert.equal(verify(r).status,'invalid-register');
});
test('closure needs chronology, distinct reviewer and new observation after retest',()=>{
 const r=complete();r.incidents=[closed()];assert.equal(verify(r).status,'ready-for-human-review');
 r.results[0].observedAt=when(15);assert.equal(verify(r).status,'invalid-register');
 r.results[0].observedAt=when(0);r.incidents[0].reviewerRole='technical';assert.equal(verify(r).status,'invalid-register');
 r.incidents[0]=closed();r.incidents[0].retestedAt=when(25);assert.equal(verify(r).status,'invalid-register');
});
test('incident rejects numbers, arrays, unexpected fields, duplicate IDs and invalid timestamp without data echo',()=>{
 for(const mutate of [i=>i.id=['OBS-001'],i=>i.id=1,i=>i.description='private',i=>i.detectedAt='invalid',i=>i.category='__proto__',i=>i.state='deferral']){
  const r=complete(),i=open();mutate(i);r.incidents=[i];const v=verify(r);assert.equal(v.status,'invalid-register');assert.doesNotMatch(JSON.stringify(v),/private/);
 }
 const r=complete();r.incidents=[open(),open()];assert.equal(verify(r).status,'invalid-register');
});
test('phase31 evidence requires all seven exact scenes and full successful revision',()=>{
 const {quality,demo}=evidence();assert.equal(validateDemoEvidence(quality,demo,revision).length,7);
 for(const mutate of [d=>d.revision='c'.repeat(40),d=>d.results.pop(),d=>d.results[1]=d.results[0],d=>d.results[0].capture='../secret',d=>d.results[0].blockedWrite=false,d=>d.capturesDirectory='../secret',d=>d.externalServices='connected']){
  const bad=structuredClone(demo);mutate(bad);assert.throws(()=>validateDemoEvidence(quality,bad,revision));
 }
 const bad=structuredClone(quality);bad.results.pop();assert.throws(()=>validateDemoEvidence(bad,demo,revision));const interim=structuredClone(quality);interim.results=interim.results.slice(0,qualityPlan('full').findIndex(x=>x.id==='institutional-fixture'));assert.equal(validateDemoEvidence(interim,demo,revision,{interim:true}).length,7);
});
test('real packet output binds capture hashes; cannot overwrite; mismatched capture evidence or symlink rejected',async()=>{
 const directory=await mkdtemp(join(tmpdir(),'tkd365-phase32-test-'));
 try{
  const {quality,demo}=evidence(),captures=join(directory,demo.capturesDirectory);
  await mkdir(captures);await writeFile(join(directory,'report.json'),JSON.stringify(quality));await writeFile(join(directory,'phase31-demo-rehearsal.json'),JSON.stringify(demo));
  const fake=Buffer.alloc(1200);Buffer.from([137,80,78,71,13,10,26,10]).copy(fake);
  for(const c of demo.results)await writeFile(join(captures,c.capture),fake);
  const e=await loadDemoEvidence(directory,revision);assert.equal(e.captures.length,7);assert.match(e.evidenceId,/^[a-f0-9]{64}$/);
  const output=join(directory,'kit');const kit=await writeInstitutionalPacket(output,e);assert.equal(kit.files,4);
  const register=JSON.parse(await readFile(join(output,'registre.example.json'),'utf8'));assert.equal(reviewInstitutionalRegister(register,{revision,evidenceId:e.evidenceId}).status,'review-incomplete');
  await assert.rejects(writeInstitutionalPacket(output,e));await assert.rejects(outsideCheckout(directory,output));
  fake[20]=1;await writeFile(join(captures,demo.results[0].capture),fake);
  const changed=await loadDemoEvidence(directory,revision);assert.notEqual(e.evidenceId,changed.evidenceId);assert.equal(reviewInstitutionalRegister(register,{revision,evidenceId:changed.evidenceId}).status,'invalid-register');
  await rm(join(captures,demo.results[0].capture));await symlink(join(captures,demo.results[1].capture),join(captures,demo.results[0].capture));await assert.rejects(loadDemoEvidence(directory,revision));
 }finally{await rm(directory,{recursive:true,force:true});}
});
