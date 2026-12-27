import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHash } from 'node:crypto';
import { mkdir,mkdtemp,readFile,writeFile,rm,symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { auditArtifacts } from '../release/artifact-audit.mjs';
import { prepareHandoff } from '../release/release-handoff.mjs';
import { verifyPreproduction,READINESS_CHECKS } from '../release/preproduction-readiness.mjs';
import { qualityPlan } from '../quality/plan.mjs';

const revision='a'.repeat(40),prior='b'.repeat(40);
const now=Date.parse('2027-01-01T12:00:00.000Z');
const digest=buf=>createHash('sha256').update(buf).digest('hex');
const origin='https://syntheticproject.supabase.co',key='sb_publishable_'+'x'.repeat(32);
const env={NODE_ENV:'production',PORT:'5199',BASE_PATH:'/',TKD365_EXPECTED_SUPABASE_ORIGIN:origin,VITE_SUPABASE_URL:origin,SUPABASE_URL:origin,VITE_SUPABASE_ANON_KEY:key,SUPABASE_ANON_KEY:key};
async function put(path,value){
  const bytes=JSON.stringify(value,null,2)+'\n';await writeFile(path,bytes);return digest(bytes);
}
const read=async p=>JSON.parse(await readFile(p,'utf8'));
async function setup(t){
  const root=await mkdtemp(join(tmpdir(),'tkd365-readiness-test-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const evidenceDir=join(root,'evidence'),outputParent=join(root,'handoffs'),trust=join(root,'trust');
  await Promise.all([evidenceDir,outputParent,trust].map(p=>mkdir(p)));
  async function release(label,rev){
    const webDir=join(root,label+'-web'),apiDir=join(root,label+'-api');
    await mkdir(join(webDir,'assets'),{recursive:true});await mkdir(apiDir);
    await writeFile(join(webDir,'index.html'),'<html><script src="/assets/main.js"></script><div id="root"></div></html>');
    await writeFile(join(webDir,'manifest.json'),'{}');
    await writeFile(join(webDir,'sw.js'),'// '+label);
    await writeFile(join(webDir,'assets/main.js'),JSON.stringify([origin,key,label]));
    await writeFile(join(apiDir,'index.mjs'),'export const release='+JSON.stringify(label)+';');
    const manifest=await auditArtifacts({webDir,apiDir,mode:'candidate',env,revision:rev});
    assert.equal(manifest.status,'passed');
    const prepared=await prepareHandoff({webDir,apiDir,outputParent,trustedManifest:manifest,revision:rev,mode:'candidate',env});
    const file=join(trust,label+'.json'),hash=await put(file,manifest);
    return {directory:prepared.directory,file,hash};
  }
  const current=await release('current',revision),old=await release('previous',prior);
  const qualityReport=join(trust,'quality.json');
  await put(qualityReport,{revision,mode:'full',verdict:'automated-passed',results:qualityPlan('full').map(s=>({id:s.id,status:'passed'}))});
  const common={schema:1,environment:'preproduction',targetCode:'STAGE-001',candidateRevision:revision,rollbackRevision:prior,candidateManifestSha256:current.hash,rollbackManifestSha256:old.hash};
  const dossier={...common,receipts:{}},dossierFile=join(evidenceDir,'dossier.json');
  for(const id of READINESS_CHECKS){
    const r={...common,check:id,observedAt:'2027-01-01T10:00:00.000Z',reviewerCode:'OP-TEST',status:'passed'};
    if(id==='db-restore'||id==='storage-restore')r.rpoSeconds=600;
    if(id==='app-rollback')r.rtoSeconds=1500;
    dossier.receipts[id]=await put(join(evidenceDir,id+'.json'),r);
  }
  await put(dossierFile,dossier);
  const args={evidenceDir,candidateDir:current.directory,candidateManifest:current.file,rollbackDir:old.directory,rollbackManifest:old.file,qualityReport,revision,now};
  return {args,dossier,dossierFile,async change(id,patch){
    const p=join(evidenceDir,id+'.json');dossier.receipts[id]=await put(p,{...await read(p),...patch});await put(dossierFile,dossier);
  }};
}
test('both distinct releases and 14 scoped receipts verified, but publication always blocked',async t=>{
  const f=await setup(t),r=await verifyPreproduction(f.args);
  assert.equal(r.verdict,'REVIEW_REQUIRED');assert.equal(r.publication,'blocked');
  assert.deepEqual(r.verifiedChecks,READINESS_CHECKS);assert.equal(r.requiredChecks,14);
  assert.notEqual(await readFile(join(f.args.candidateDir,'api','index.mjs'),'utf8'),await readFile(join(f.args.rollbackDir,'api','index.mjs'),'utf8'));
});
test('missing, rejected and unhashed receipts prevent review',async t=>{
  const f=await setup(t);await rm(join(f.args.evidenceDir,'physical-pss.json'));
  await f.change('role-access',{status:'failed'});
  f.dossier.receipts.capacity=null;await put(f.dossierFile,f.dossier);
  const r=await verifyPreproduction(f.args);assert.equal(r.verdict,'NO_GO');
  assert.deepEqual(r.issues,['role-access:NOT_PASSED','physical-pss:RECEIPT_UNREADABLE','capacity:MISSING_OR_INVALID_HASH']);
});
test('edited receipt without updated reference hash refuses review',async t=>{
  const f=await setup(t),p=join(f.args.evidenceDir,'role-access.json');
  await put(p,{...await read(p),reviewerCode:'OP-NEW'});
  assert.deepEqual((await verifyPreproduction(f.args)).issues,['role-access:HASH_MISMATCH']);
});
test('wrong target, candidate, rollback or manifest cannot be recycled',async t=>{
  const f=await setup(t);
  await f.change('role-access',{targetCode:'STAGE-002'});
  await f.change('two-device-offline',{candidateRevision:prior});
  await f.change('physical-pss',{rollbackRevision:revision});
  await f.change('https-routing',{candidateManifestSha256:'c'.repeat(64)});
  assert.equal((await verifyPreproduction(f.args)).issues.length,4);
});
test('receipts with stale backups, invalid dates or future timestamps are rejected',async t=>{
  const f=await setup(t);
  await f.change('db-backup',{observedAt:'2026-12-30T10:00:00.000Z'});
  await f.change('storage-backup',{observedAt:'2027-01-01T12:01:00.000Z'});
  await f.change('physical-pss',{observedAt:'2026-11-01T00:00:00.000Z'});
  await f.change('https-routing',{observedAt:'2026-02-30T00:00:00.000Z'});
  assert.equal((await verifyPreproduction(f.args)).issues.every(v=>v.endsWith('STALE_OR_INVALID_DATE')),true);
  assert.equal((await verifyPreproduction(f.args)).issues.length,4);
});
test('recovery time and recovery point limits are fail-closed and zero is permitted',async t=>{
  const f=await setup(t);
  await f.change('app-rollback',{rtoSeconds:1801});
  await f.change('db-restore',{rpoSeconds:901});
  await f.change('storage-restore',{rpoSeconds:-1});
  assert.equal((await verifyPreproduction(f.args)).issues.length,3);
  await f.change('app-rollback',{rtoSeconds:1800});
  await f.change('db-restore',{rpoSeconds:900});
  await f.change('storage-restore',{rpoSeconds:0});
  assert.equal((await verifyPreproduction(f.args)).verdict,'REVIEW_REQUIRED');
});
test('modified current or previous bytes block review even if receipts say passed',async t=>{
  const f=await setup(t),a=join(f.args.candidateDir,'api','index.mjs'),b=join(f.args.rollbackDir,'api','index.mjs');
  const initial=await readFile(a);
  await writeFile(a,'corrupt');assert.deepEqual((await verifyPreproduction(f.args)).issues,['CANDIDATE_INTEGRITY_FAILED']);
  await writeFile(a,initial);await writeFile(b,'corrupt');
  assert.deepEqual((await verifyPreproduction(f.args)).issues,['ROLLBACK_INTEGRITY_FAILED']);
});
test('embedded manifests are not trust originals and releases must be separate',async t=>{
  const f=await setup(t);
  assert.deepEqual((await verifyPreproduction({...f.args,candidateManifest:join(f.args.candidateDir,'release-artifacts.json')})).issues,['TRUST_INPUT_NOT_SEPARATE']);
  assert.deepEqual((await verifyPreproduction({...f.args,rollbackDir:f.args.candidateDir})).issues,['DIRECTORIES_NOT_ISOLATED']);
});
test('wrong manifest bytes, incomplete CI and another revision refuse review',async t=>{
  const f=await setup(t),original=await readFile(f.args.candidateManifest);
  await writeFile(f.args.candidateManifest,original.toString().trim());
  assert.deepEqual((await verifyPreproduction(f.args)).issues,['TRUST_MANIFEST_HASH_MISMATCH']);
  await writeFile(f.args.candidateManifest,original);
  const report=await read(f.args.qualityReport);report.results.pop();await put(f.args.qualityReport,report);
  assert.deepEqual((await verifyPreproduction(f.args)).issues,['FULL_QUALITY_REPORT_REQUIRED']);
  assert.deepEqual((await verifyPreproduction({...f.args,revision:prior})).issues,['DOSSIER_INVALID']);
});
test('symlinked receipt and arbitrary extra receipt fields are rejected; no contents are echoed',async t=>{
  const f=await setup(t),file=join(f.args.evidenceDir,'capacity.json'),copy=join(f.args.evidenceDir,'fake.json');
  await writeFile(copy,await readFile(file));await rm(file);await symlink(copy,file);
  await f.change('local-queues',{unapproved:'private-data'});
  const r=await verifyPreproduction(f.args);
  assert.deepEqual(r.issues,['capacity:RECEIPT_UNREADABLE','local-queues:SCOPE_OR_SCHEMA_MISMATCH']);
  assert.ok(!JSON.stringify(r).includes('private-data'));
  assert.equal(r.publication,'blocked');
});
