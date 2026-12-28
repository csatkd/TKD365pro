import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp,mkdir,writeFile,readFile,rm,symlink,readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join,resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { buildTrainingScenario, trainingExercises,trainingRoles,supportCategories,trainingKitFiles,createTrainingKit,verifyTrainingKit } from '../release/pilot-training-kit.mjs';
import { reviewTrainingSupport,reviewTrainingExercises,readTrainingSupport,readTrainingExercises } from '../release/training-support.mjs';
import { pilotChecks } from '../release/pilot-qualification.mjs';
const root=resolve(fileURLToPath(new URL('../..',import.meta.url)));
const revision='a'.repeat(40),options={revision,target:'cpanel',clubs:2,participants:50};
const now=Date.parse('2027-01-10T12:00:00.000Z'),at=h=>'2027-01-10T'+String(h).padStart(2,'0')+':00:00.000Z';
const digest=b=>createHash('sha256').update(b).digest('hex');
const meta={schema:1,scope:'synthetic-training-only',revision,target:'cpanel',publication:'blocked',realDataPilot:'blocked'};
test('synthetic dataset is deterministic, bounded, balanced across clubs and all three disciplines',()=>{
  for(const clubs of [2,3])for(const participants of [12,25,50,100]){
    const opts={...options,clubs,participants},s=buildTrainingScenario(opts);
    assert.deepEqual(s,buildTrainingScenario(opts));assert.equal(s.roster.length,participants);assert.equal(s.clubs.length,clubs);assert.equal(s.event.events,1);
    assert.equal(new Set(s.roster.map(a=>a.code)).size,participants);
    for(const club of s.clubs)for(const cat of s.categories)assert.ok(s.roster.some(a=>a.club===club&&a.category===cat.code));
    assert.deepEqual([...new Set(s.roster.map(a=>a.ageBand))].sort(),['ADULT_SIM','MINOR_SIM']);
    assert.equal(s.realAccounts,false);assert.equal(s.realDocuments,false);assert.equal(s.realNotifications,false);assert.equal(s.realPayments,false);assert.equal(s.importable,false);assert.equal(s.publication,'blocked');assert.equal(s.realDataPilot,'blocked');
    assert.ok(s.roster.every(a=>Object.keys(a).sort().join('|')==='ageBand|category|club|code|discipline'));
    assert.equal(new Set(s.actors.map(a=>a.code)).size,s.actors.length);
    assert.deepEqual([...new Set(s.actors.map(a=>a.role))].sort(),[...trainingRoles].sort());
  }
});
test('invalid scope, real target, invalid bounds and malformed revision are rejected',()=>{
  for(const invalid of [{clubs:1},{clubs:4},{participants:11},{participants:101},{participants:12.5},{target:'production'},{revision:'not-sha'}])assert.throws(()=>buildTrainingScenario({...options,...invalid}));
});
test('all 20 Phase 29 requirements have distinct training exercises and known roles',()=>{
  assert.deepEqual(trainingExercises.map(e=>e.check),pilotChecks.map(c=>c.id));assert.equal(new Set(trainingExercises.map(e=>e.id)).size,20);
  for(const e of trainingExercises){assert.ok(trainingRoles.includes(e.role));assert.ok(e.instruction&&e.expected);}
  for(const c of supportCategories)assert.ok(trainingExercises.some(e=>e.id===c.exercise));
});
test('kit includes both host models, nine guides, pending exercise list and no active configuration',async()=>{
  const files=await trainingKitFiles(root,options),manifest=JSON.parse(files.get('manifest.json'));
  assert.equal(manifest.kind,'training-material-not-release-artifacts');assert.equal(manifest.files.length,files.size-1);
  for(const e of manifest.files){const bytes=files.get(e.path);assert.equal(e.bytes,bytes.length);assert.equal(e.sha256,digest(bytes));}
  assert.ok(files.has('deployment/cpanel/htaccess.example'));assert.ok(files.has('deployment/vps/nginx-staging.conf.example'));assert.ok(files.has('deployment/vps/tkd365-staging.service.example'));
  assert.ok([...files.keys()].every(k=>!k.endsWith('.env')&&!k.endsWith('.mjs')&&!k.endsWith('.sql')));
  const guides=files.get('guides-by-role.md').toString();for(const role of trainingRoles)assert.ok(guides.includes('## '+role+'\n'));
  const result=JSON.parse(files.get('exercise-results.example.json'));assert.equal(result.results.length,20);assert.ok(result.results.every(r=>r.status==='pending'));
  assert.deepEqual(JSON.parse(files.get('support-log.example.json')).records,[]);
  for(const [name,bytes] of await trainingKitFiles(root,options))assert.ok(bytes.equals(files.get(name)));
});
async function disk(t){const dir=await mkdtemp(join(tmpdir(),'tkd365-training-'));t.after(()=>rm(dir,{recursive:true,force:true}));return dir;}
test('new kit is byte-verified, never overwritten, and refuses another revision, target or participant count',async t=>{
  const dir=await disk(t),path=join(dir,'kit');const report=await createTrainingKit(root,path,options);
  assert.equal(report.status,'training-kit-verified');assert.equal(report.publication,'blocked');assert.equal(report.participants,50);
  assert.deepEqual(await verifyTrainingKit(root,path,options),report);
  await assert.rejects(createTrainingKit(root,path,options));
  for(const changed of [{target:'vps'},{participants:51},{revision:'b'.repeat(40)}])await assert.rejects(verifyTrainingKit(root,path,{...options,...changed}));
});
test('tampering cannot be hidden by rewriting the included digest or manifest',async t=>{
  const dir=await disk(t),path=join(dir,'kit');await createTrainingKit(root,path,options);
  const file=join(path,'scenario.json'),m=join(path,'manifest.json'),bytes=Buffer.from('{"replacement":true}\n');
  await writeFile(file,bytes);const manifest=JSON.parse(await readFile(m,'utf8'));
  const record=manifest.files.find(f=>f.path==='scenario.json');record.bytes=bytes.length;record.sha256=digest(bytes);await writeFile(m,JSON.stringify(manifest,null,2)+'\n');
  await assert.rejects(verifyTrainingKit(root,path,options));
});
test('missing, extra, symbolic entries, and output inside checkout are refused',async t=>{
  const dir=await disk(t),path=join(dir,'kit');await createTrainingKit(root,path,options);
  await writeFile(join(path,'secret.txt'),'PRIVATE-MARKER');await assert.rejects(verifyTrainingKit(root,path,options));await rm(join(path,'secret.txt'));
  await mkdir(join(path,'extra'));await assert.rejects(verifyTrainingKit(root,path,options));await rm(join(path,'extra'),{recursive:true});
  const f=join(path,'scenario.json');await rm(f);await assert.rejects(verifyTrainingKit(root,path,options));
  await symlink(join(path,'manifest.json'),f);await assert.rejects(verifyTrainingKit(root,path,options));
  await assert.rejects(createTrainingKit(root,join(root,'SHOULD-NOT-EXIST'),options));
});
function resolved(c,i){return {id:'INC-'+String(i+1).padStart(3,'0'),category:c.category,exercise:c.exercise,state:'resolved',detectedAt:at(8),acknowledgedAt:at(9),resolvedAt:at(10),reviewedAt:at(11),resolution:c.resolution,reviewerRole:c.owner,secondReviewRole:c.severity==='P1'?'technical':null};}
const support=()=>({...meta,records:supportCategories.map(resolved)});
const review=(log)=>reviewTrainingSupport(log,{revision,now});
test('all eight incident exercises declared resolved produce reviewability only, not authorization',()=>{
  const r=review(support());assert.equal(r.status,'exercise-reviewable');assert.equal(r.counts.resolved.P1,3);assert.equal(r.counts.resolved.P2,3);assert.equal(r.counts.resolved.P3,2);assert.ok(r.coverage.every(c=>c.resolved));assert.equal(r.realDataPilot,'blocked');assert.equal(r.publication,'blocked');
});
test('empty, missing category and outstanding incidents keep support exercises incomplete',()=>{
  assert.equal(review({...meta,records:[]}).status,'no-exercises-recorded');
  const s=support();s.records.pop();assert.equal(review(s).status,'exercise-review-required');
  const row=s.records[0];Object.assign(row,{state:'open',acknowledgedAt:null,resolvedAt:null,reviewedAt:null,resolution:null,reviewerRole:null,secondReviewRole:null});
  const r=review(s);assert.equal(r.status,'exercise-review-required');assert.equal(r.counts.open.P1,1);
  row.state='triaged';row.acknowledgedAt=at(9);assert.equal(review(s).counts.triaged.P1,1);
});
test('incident register rejects unsupported fields, wrong SHA, invalid state, dates, duplicate codes or missing P1 review',()=>{
  for(const mutate of [s=>s.records[0].details='PRIVATE-MARKER',s=>s.records[0].category='OTHER',s=>s.records[0].exercise='EX-09',s=>s.records[0].state='done',s=>s.records[0].acknowledgedAt=at(7),s=>s.records[0].reviewedAt=at(13),s=>s.records[0].resolvedAt='2027-02-31T10:00:00.000Z',s=>s.records[0].secondReviewRole=null,s=>s.records[0].reviewerRole='functional',s=>s.records[0].resolution='service-restored',s=>s.records[0].id=s.records[1].id,s=>s.revision='c'.repeat(40),s=>s.publication='allowed']){
    const s=support();mutate(s);const r=review(s);assert.equal(r.status,'invalid-register');assert.doesNotMatch(JSON.stringify(r),/PRIVATE-MARKER|INC-001/);
  }
});
const exerciseLog=()=>({...meta,results:trainingExercises.map(e=>({exercise:e.id,check:e.check,status:'passed',observedAt:at(10),reviewerRole:pilotChecks.find(c=>c.id===e.check).role}))});
test('exercise checklist is exact and never becomes Phase 29 evidence',()=>{
  const e=exerciseLog(),r=reviewTrainingExercises(e,{revision,now});assert.equal(r.status,'exercise-checklist-reviewable');assert.equal(r.publication,'blocked');assert.equal(r.realDataPilot,'blocked');
  e.results[0].status='failed';assert.equal(reviewTrainingExercises(e,{revision,now}).status,'exercise-checklist-incomplete');
  Object.assign(e.results[0],{status:'pending',observedAt:null,reviewerRole:null});assert.equal(reviewTrainingExercises(e,{revision,now}).status,'exercise-checklist-incomplete');
});
test('exercise checklist rejects missing or duplicate exercise, false pending or wrong reviewer',()=>{
  for(const mutate of [e=>e.results.pop(),e=>e.results[0]=e.results[1],e=>e.results[0].status='pending',e=>e.results[0].reviewerRole='privacy',e=>e.results[0].observedAt=at(13),e=>e.results[0].notes='PRIVATE-MARKER',e=>e.results[0].check='auth-two-clubs']){
    const e=exerciseLog();mutate(e);const r=reviewTrainingExercises(e,{revision,now});assert.equal(r.status,'invalid-checklist');assert.doesNotMatch(JSON.stringify(r),/PRIVATE-MARKER/);
  }
});
test('local support reader and CLI emit bounded statuses without private filenames or raw rows',async t=>{
  const dir=await disk(t),path=join(dir,'private-marker.json');await writeFile(path,JSON.stringify(support()));
  assert.equal((await readTrainingSupport(path,{revision,now})).status,'exercise-reviewable');
  await writeFile(path,JSON.stringify(exerciseLog()));assert.equal((await readTrainingExercises(path,{revision,now})).status,'exercise-checklist-reviewable');
  const cli=fileURLToPath(new URL('../release/check-training-support.mjs',import.meta.url));
  const r=spawnSync(process.execPath,[cli,'--offline-training-exercises',path,'b'.repeat(40)],{encoding:'utf8',timeout:10000});
  assert.equal(r.status,1);assert.equal(JSON.parse(r.stdout).status,'invalid-checklist');assert.doesNotMatch(r.stdout,/private-marker|INC-001/);
  const link=join(dir,'alias');await symlink(path,link);await assert.rejects(readTrainingSupport(link,{revision,now}));
});
