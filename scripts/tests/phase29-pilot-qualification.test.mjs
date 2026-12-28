import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mkdtemp,mkdir,writeFile,readFile,rm,symlink } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { evaluatePilotDossier,checkPilotDirectory,pilotChecks } from '../release/pilot-qualification.mjs';
import { auditArtifacts } from '../release/artifact-audit.mjs';
import { prepareHandoff } from '../release/release-handoff.mjs';
import { qualityPlan } from '../quality/plan.mjs';

const revision='a'.repeat(40),digest=b=>createHash('sha256').update(b).digest('hex');
const now=Date.parse('2027-01-10T15:00:00.000Z'),at=(h)=>'2027-01-10T'+String(h).padStart(2,'0')+':00:00.000Z';
const proof=id=>Buffer.from('Fictional sanitised proof for '+id);
const reviewers={technical:'TECH-01',functional:'FUNC-02',privacy:'PRIV-03'};
function fixture(){
  const context={revision,qualitySha256:'b'.repeat(64),manifestSha256:'c'.repeat(64),qualityVerified:true,handoffVerified:true,proofHashes:new Map(pilotChecks.map(c=>[c.id,digest(proof(c.id))])),now};
  const dossier={schema:1,scope:'isolated-staging',pilotKind:'synthetic-club-rehearsal',revision,environment:'STAGING-FIXTURE',target:'vps',
    qualitySha256:context.qualitySha256,manifestSha256:context.manifestSha256,campaignStart:at(8),campaignEnd:at(13),
    reviews:Object.entries(reviewers).map(([role,reviewer])=>({role,reviewer,reviewedAt:at(14)})),
    pilot:{clubs:2,participants:50,events:1,realPersonalData:false,realNotifications:false,realPayments:false,productionWrites:false},
    load:{agreedAt:at(8),maxP95Ms:2500,maxUnexpectedRate:.01,maxThrottleRate:.05,stages:[25,50,100].map((accounts,i)=>({accounts,observedAt:at(9+i),attempted:accounts*2,passed:accounts*2,unexpected:0,throttled:0,p95Ms:100,integrityFailures:0,isolationFailures:0}))},
    restore:{agreedAt:at(8),observedAt:at(12),rpoSeconds:600,rtoSeconds:3600,lostSeconds:0,restoreSeconds:120,sqlIntegrity:true,storageExpected:12,storageVerified:12,rlsRechecked:true,distinctRestoreProject:true},
    checks:pilotChecks.map(c=>({id:c.id,status:'passed',scope:'isolated-staging',revision,environment:'STAGING-FIXTURE',manifestSha256:context.manifestSha256,observedAt:at(13),reviewer:reviewers[c.role],proofSha256:context.proofHashes.get(c.id)}))};
  return {dossier,context};
}
const review=(change,contextChange={})=>{const {dossier,context}=fixture();change(dossier);return evaluatePilotDossier(dossier,{...context,...contextChange});};
const noGo=r=>{assert.equal(r.status,'no-go');assert.equal(r.publication,'blocked');assert.equal(r.realDataPilot,'blocked');};
test('all 20 mandatory checks and three independent roles can be reviewed but never authorize publication',()=>{
  const {dossier,context}=fixture(),r=evaluatePilotDossier(dossier,context);
  assert.equal(r.status,'eligible-for-human-pilot-review');assert.equal(r.publication,'blocked');assert.equal(r.realDataPilot,'blocked');assert.equal(r.proofAuthenticity,'human-verification-required');
  assert.equal(r.checks.length,20);assert.equal(r.flags.length,10);assert.ok(r.checks.every(c=>c.passed));assert.ok(r.flags.every(c=>c.passed));
  assert.doesNotMatch(JSON.stringify(r),/STAGING-FIXTURE|TECH-01|aaaaaa|bbbbbb|Fictional/);
});
test('missing, duplicated, unknown, pending and failed checks are all blocking',()=>{
  for(const mutate of [d=>d.checks.pop(),d=>d.checks[0]=d.checks[1],d=>d.checks[0].id='other',d=>d.checks[0].status='pending',d=>d.checks[0].status='failed'])noGo(review(mutate));
});
test('synthetic CI, quick-only/full failed, wrong revision and fixture handoff cannot qualify staging',()=>{
  for(const context of [{qualityVerified:false},{handoffVerified:false},{revision:'d'.repeat(40)},{qualitySha256:'d'.repeat(64)},{manifestSha256:'d'.repeat(64)}])noGo(review(()=>{},context));
  noGo(review(d=>d.scope='fixture'));noGo(review(d=>d.checks[0].scope='fixture'));
});
test('each claim binds to environment, immutable release, reviewer and proof bytes',()=>{
  for(const mutate of [d=>d.checks[0].environment='STAGING-OTHER',d=>d.checks[0].revision='d'.repeat(40),d=>d.checks[0].manifestSha256='d'.repeat(64),d=>d.checks[0].reviewer='FUNC-02',d=>d.checks[0].proofSha256='d'.repeat(64)])noGo(review(mutate));
  noGo(review(()=>{},{proofHashes:new Map()}));
});
test('campaign, evidence and human reviews must be current, ordered and UTC',()=>{
  for(const mutate of [d=>d.campaignEnd=at(16),d=>d.campaignStart='2026-11-01T00:00:00.000Z',d=>d.checks[0].observedAt=at(7),d=>d.reviews[0].reviewedAt=at(12),d=>d.reviews[0].reviewedAt=at(16),d=>d.campaignStart='2027-01-10T08:00:00+00:00',d=>d.campaignStart='2027-02-31T08:00:00.000Z'])noGo(review(mutate));
  noGo(review(()=>{},{now:now+31*86400000}));
});
test('self-review, missing privacy review, duplicated role and arbitrary fields cannot pass',()=>{
  for(const mutate of [d=>d.reviews[1].reviewer=d.reviews[0].reviewer,d=>d.reviews.pop(),d=>d.reviews[0].role='privacy',d=>d.checks[0].rawPersonalData='PRIVATE-MARKER',d=>d.notes='PRIVATE-MARKER']){
    const r=review(mutate);noGo(r);assert.doesNotMatch(JSON.stringify(r),/PRIVATE-MARKER/);
  }
});
test('pilot stays bounded to one synthetic event, no personal data delivery or production writes',()=>{
  for(const field of ['realPersonalData','realNotifications','realPayments','productionWrites'])noGo(review(d=>d.pilot[field]=true));
  for(const changes of [{events:2},{clubs:4},{participants:101},{participants:0}])noGo(review(d=>Object.assign(d.pilot,changes)));
});
test('load requires ordered 25/50/100 measured accounts and honest aggregate reconciliation',()=>{
  for(const mutate of [d=>d.load.stages.pop(),d=>d.load.stages.reverse(),d=>d.load.stages[0].accounts=24,d=>d.load.stages[0].attempted=1,d=>d.load.stages[0].passed=0,d=>d.load.stages[0].p95Ms=2501,d=>d.load.stages[0].integrityFailures=1,d=>d.load.stages[0].isolationFailures=1,d=>d.load.maxUnexpectedRate=1,d=>d.load.agreedAt=at(10),d=>d.checks.find(c=>c.id==='progressive-load').observedAt=at(10)])noGo(review(mutate));
  noGo(review(d=>{d.load.stages[2].unexpected=3;d.load.stages[2].passed-=3;}));
  noGo(review(d=>{d.load.stages[2].throttled=11;d.load.stages[2].passed-=11;}));
});
test('restore requires SQL, nonempty exact Storage inventory, RLS and independently restored project',()=>{
  for(const mutate of [d=>d.restore.sqlIntegrity=false,d=>d.restore.storageExpected=0,d=>d.restore.storageVerified=11,d=>d.restore.rlsRechecked=false,d=>d.restore.distinctRestoreProject=false,d=>d.restore.lostSeconds=601,d=>d.restore.restoreSeconds=3601,d=>d.restore.observedAt=at(7),d=>d.checks.find(c=>c.id==='sql-storage-restore').observedAt=at(11)])noGo(review(mutate));
});
async function diskFixture(t){
  const base=await mkdtemp(join(tmpdir(),'tkd365-pilot-'));t.after(()=>rm(base,{recursive:true,force:true}));
  const root=join(base,'dossier'),webDir=join(base,'web'),apiDir=join(base,'api'),outputParent=join(base,'package');
  await mkdir(join(root,'evidence'),{recursive:true});await mkdir(join(webDir,'assets'),{recursive:true});await mkdir(apiDir);await mkdir(outputParent);
  const origin='https://syntheticpilot.supabase.co',key='sb_publishable_'+'x'.repeat(32);
  const env={NODE_ENV:'production',PORT:'5199',BASE_PATH:'/',TKD365_EXPECTED_SUPABASE_ORIGIN:origin,VITE_SUPABASE_URL:origin,SUPABASE_URL:origin,VITE_SUPABASE_ANON_KEY:key,SUPABASE_ANON_KEY:key};
  await writeFile(join(webDir,'index.html'),'<html><script src="/assets/main.js"></script><div id="root"></div></html>');
  await writeFile(join(webDir,'manifest.json'),'{}');await writeFile(join(webDir,'sw.js'),'// fixture');
  await writeFile(join(webDir,'assets/main.js'),JSON.stringify([origin,key]));await writeFile(join(apiDir,'index.mjs'),'export {};');
  const trustedManifest=await auditArtifacts({webDir,apiDir,mode:'candidate',env,revision});
  assert.equal(trustedManifest.status,'passed');
  const staged=await prepareHandoff({webDir,apiDir,outputParent,trustedManifest,revision,mode:'candidate',env});
  const {rename}=await import('node:fs/promises');await rename(staged.directory,join(root,'handoff'));
  const quality={revision,mode:'full',verdict:'automated-passed',results:qualityPlan('full').map(c=>({id:c.id,status:'passed'}))};
  const {dossier}=fixture();const q=Buffer.from(JSON.stringify(quality)),m=Buffer.from(JSON.stringify(trustedManifest));
  dossier.qualitySha256=digest(q);dossier.manifestSha256=digest(m);
  for(const row of dossier.checks){row.manifestSha256=dossier.manifestSha256;await writeFile(join(root,'evidence',row.id+'.proof'),proof(row.id));}
  const save=()=>writeFile(join(root,'pilot.json'),JSON.stringify(dossier));
  await save();await writeFile(join(root,'quality-report.json'),q);await writeFile(join(root,'release-artifacts.json'),m);
  return {root,dossier,quality,save,trustedManifest};
}
test('disk qualification verifies exact candidate package and all SHA256 evidence locally',async t=>{
  const f=await diskFixture(t);const value=await checkPilotDirectory(f.root,{revision,now});
  assert.equal(value.status,'eligible-for-human-pilot-review');assert.equal(value.publication,'blocked');
  await writeFile(join(f.root,'handoff','api','index.mjs'),'export const modified=1;');
  const changed=await checkPilotDirectory(f.root,{revision,now});noGo(changed);assert.equal(changed.flags.find(f=>f.id==='exact-candidate-bytes').passed,false);
});
test('missing, modified or symlinked proof and altered full quality cannot be substituted',async t=>{
  const f=await diskFixture(t),p=join(f.root,'evidence',pilotChecks[0].id+'.proof');
  await writeFile(p,'PRIVATE-SENTINEL');const modified=await checkPilotDirectory(f.root,{revision,now});noGo(modified);assert.doesNotMatch(JSON.stringify(modified),/PRIVATE-SENTINEL/);
  await rm(p);noGo(await checkPilotDirectory(f.root,{revision,now}));
  await symlink(join(f.root,'quality-report.json'),p);noGo(await checkPilotDirectory(f.root,{revision,now}));
  await rm(p);await writeFile(p,proof(pilotChecks[0].id));
  f.quality.results.pop();const q=Buffer.from(JSON.stringify(f.quality));f.dossier.qualitySha256=digest(q);await f.save();await writeFile(join(f.root,'quality-report.json'),q);
  const incomplete=await checkPilotDirectory(f.root,{revision,now});noGo(incomplete);assert.equal(incomplete.flags.find(f=>f.id==='exact-full-quality').passed,false);
});
test('unexpected private dossier entries, root symlinks and extra proof files are refused',async t=>{
  const f=await diskFixture(t);await writeFile(join(f.root,'evidence','unknown.proof'),'secret');
  await assert.rejects(checkPilotDirectory(f.root,{revision,now}));await rm(join(f.root,'evidence','unknown.proof'));
  await writeFile(join(f.root,'extra'), 'secret');await assert.rejects(checkPilotDirectory(f.root,{revision,now}));await rm(join(f.root,'extra'));
  await symlink(f.root,f.root+'-alias');await assert.rejects(checkPilotDirectory(f.root+'-alias',{revision,now}));
});

test('blank repository template has every mandatory check and cannot grant pilot permission',async()=>{
  const template=JSON.parse(await readFile(new URL('../../docs/templates/pilot-dossier.example.json',import.meta.url),'utf8'));
  assert.deepEqual(template.checks.map(c=>c.id),pilotChecks.map(c=>c.id));
  assert.ok(template.checks.every(c=>c.status==='pending'));
  noGo(evaluatePilotDossier(template,{revision,now}));
});
test('CLI returns a bounded refusal without showing path, evidence contents or secrets',async t=>{
  const f=await diskFixture(t);const cli=fileURLToPath(new URL('../release/check-pilot-dossier.mjs',import.meta.url));
  const run=spawnSync(process.execPath,[cli,'--offline-pilot-dossier',f.root,'d'.repeat(40)],{encoding:'utf8',timeout:10000});
  assert.equal(run.status,1);noGo(JSON.parse(run.stdout));assert.ok(!run.stdout.includes(f.root));assert.doesNotMatch(run.stdout,/STAGING-FIXTURE|TECH-01|Fictional/);
  const refused=spawnSync(process.execPath,[cli,'--offline-pilot-dossier',f.root+'-PRIVATE-SENTINEL',revision],{encoding:'utf8',timeout:10000});
  assert.equal(refused.status,1);assert.doesNotMatch(refused.stderr,/PRIVATE-SENTINEL/);
});
