import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdir,mkdtemp,writeFile,readFile,readdir,rm,symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { auditArtifacts,FIXTURE_ORIGIN,FIXTURE_KEY } from '../release/artifact-audit.mjs';
import { assertPassedQuality,prepareHandoff,verifyHandoff } from '../release/release-handoff.mjs';
import { qualityPlan } from '../quality/plan.mjs';

const revision='a'.repeat(40);
const env={NODE_ENV:'production',PORT:'5199',BASE_PATH:'/',VITE_SUPABASE_URL:FIXTURE_ORIGIN,SUPABASE_URL:FIXTURE_ORIGIN,VITE_SUPABASE_ANON_KEY:FIXTURE_KEY,SUPABASE_ANON_KEY:FIXTURE_KEY};
async function fixture(t){
  const root=await mkdtemp(join(tmpdir(),'tkd365-handoff-test-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const webDir=join(root,'web-source'),apiDir=join(root,'api-source'),outputParent=join(root,'output');
  await mkdir(join(webDir,'assets'),{recursive:true});await mkdir(apiDir);await mkdir(outputParent);
  await writeFile(join(webDir,'index.html'),'<html><script src="/assets/main.js"></script><div id="root"></div></html>');
  await writeFile(join(webDir,'manifest.json'),'{}');
  await writeFile(join(webDir,'sw.js'),'// fixture');
  await writeFile(join(webDir,'assets/main.js'),JSON.stringify([FIXTURE_ORIGIN,FIXTURE_KEY]));
  await writeFile(join(apiDir,'index.mjs'),'export {};');
  const trustedManifest=await auditArtifacts({webDir,apiDir,mode:'fixture',env,revision});
  assert.equal(trustedManifest.status,'passed');
  return {webDir,apiDir,outputParent,trustedManifest,revision,mode:'fixture',env};
}
const verify=(prepared,source)=>verifyHandoff({directory:prepared.directory,trustedManifest:source.trustedManifest,revision,mode:source.mode});

test('handoff contains exactly separate verified build trees and a sanitized manifest',async t=>{
  const f=await fixture(t);
  const staged=await prepareHandoff(f);
  assert.equal(staged.status,'verified');
  assert.equal(staged.publication,'blocked');
  assert.deepEqual((await readdir(staged.directory)).sort(),['api','release-artifacts.json','web']);
  assert.deepEqual(await verify(staged,f),{revision,mode:'fixture',status:'verified',publication:'blocked',webFiles:4,apiFiles:1});
  const manifest=await readFile(join(staged.directory,'release-artifacts.json'),'utf8');
  assert.ok(!manifest.includes(FIXTURE_ORIGIN));
  assert.ok(!manifest.includes(FIXTURE_KEY));
  assert.equal(await readFile(join(staged.directory,'api','index.mjs'),'utf8'),'export {};');
  const second=await prepareHandoff(f);
  assert.notEqual(second.directory,staged.directory);
  assert.equal((await readdir(f.outputParent)).length,2);
});
test('candidate mode never accepts an isolated fixture or different revision',async t=>{
  const f=await fixture(t);
  await assert.rejects(prepareHandoff({...f,mode:'candidate'}),/exact revision and mode/);
  await assert.rejects(prepareHandoff({...f,revision:'b'.repeat(40)}),/exact revision and mode/);
  await assert.rejects(prepareHandoff({...f,revision:null}),/exact revision and mode/);
  assert.deepEqual(await readdir(f.outputParent),[]);
});
test('a structurally valid synthetic candidate can be staged in candidate mode but is never publishable',async t=>{
  const f=await fixture(t);
  const origin='https://syntheticproject.supabase.co',key='sb_publishable_'+ 'x'.repeat(32);
  const candidateEnv={...env,TKD365_EXPECTED_SUPABASE_ORIGIN:origin,VITE_SUPABASE_URL:origin,SUPABASE_URL:origin,VITE_SUPABASE_ANON_KEY:key,SUPABASE_ANON_KEY:key};
  await writeFile(join(f.webDir,'assets/main.js'),JSON.stringify([origin,key]));
  const trustedManifest=await auditArtifacts({...f,mode:'candidate',env:candidateEnv});
  assert.equal(trustedManifest.status,'passed');
  const candidate={...f,mode:'candidate',env:candidateEnv,trustedManifest};
  const staged=await prepareHandoff(candidate);
  assert.equal(staged.publication,'blocked');
  assert.equal((await verify(staged,candidate)).mode,'candidate');
});
test('a changed source or extra source file refuses staging without writing a package',async t=>{
  const f=await fixture(t);
  await writeFile(join(f.apiDir,'index.mjs'),'export const changed=1;');
  await assert.rejects(prepareHandoff(f),/differs from trusted audit/);
  await writeFile(join(f.apiDir,'index.mjs'),'export {};');
  await writeFile(join(f.webDir,'assets','extra.js'),'// extra');
  await assert.rejects(prepareHandoff(f),/differs from trusted audit/);
  assert.deepEqual(await readdir(f.outputParent),[]);
});
test('handoff verification detects altered bytes, missing files and additional root entries',async t=>{
  const f=await fixture(t),staged=await prepareHandoff(f);
  const file=join(staged.directory,'api','index.mjs');
  await writeFile(file,'export {1};');
  await assert.rejects(verify(staged,f),/mismatch/);
  await writeFile(file,'export {};');
  await rm(file);
  await assert.rejects(verify(staged,f),/Missing handoff file/);
  await writeFile(file,'export {};');
  await writeFile(join(staged.directory,'extra.txt'),'untrusted');
  await assert.rejects(verify(staged,f),/Unexpected handoff root/);
});
test('rejects extra nested paths and symlinks in the handoff, including a symlink to unchanged bytes',async t=>{
  const f=await fixture(t),staged=await prepareHandoff(f);
  const empty=join(staged.directory,'web','extra');
  await mkdir(empty);
  await assert.rejects(verify(staged,f),/Unexpected handoff directory/);
  await rm(empty,{recursive:true});
  const file=join(staged.directory,'api','index.mjs');
  await rm(file);
  await symlink(join(f.apiDir,'index.mjs'),file);
  await assert.rejects(verify(staged,f),/symlink/);
});
test('refuses nested output and symlink roots before staging',async t=>{
  const f=await fixture(t);
  await assert.rejects(prepareHandoff({...f,outputParent:f.webDir}),/outside build roots/);
  const alias=join(f.outputParent,'alias');
  await symlink(f.webDir,alias);
  await assert.rejects(prepareHandoff({...f,webDir:alias}),/Invalid handoff directory/);
  assert.deepEqual(await readdir(f.outputParent),['alias']);
});
test('untrusted manifest traversal or claimed successful but inconsistent inventory is rejected',async t=>{
  const f=await fixture(t);
  const changed=structuredClone(f.trustedManifest);
  changed.web.files[0].path='../outside';
  await assert.rejects(prepareHandoff({...f,trustedManifest:changed}),/Invalid manifest entry/);
  const changed2=structuredClone(f.trustedManifest);
  changed2.api.bytes++;
  await assert.rejects(prepareHandoff({...f,trustedManifest:changed2}),/Invalid manifest summary/);
  assert.deepEqual(await readdir(f.outputParent),[]);
});
test('a changed embedded manifest cannot replace the separately retained trust input',async t=>{
  const f=await fixture(t),staged=await prepareHandoff(f);
  const included=structuredClone(f.trustedManifest);
  included.revision='b'.repeat(40);
  await writeFile(join(staged.directory,'release-artifacts.json'),JSON.stringify(included));
  await assert.rejects(verify(staged,f),/exact revision and mode/);
  await writeFile(join(staged.directory,'release-artifacts.json'),JSON.stringify({...f.trustedManifest,publicationReasons:['modified']}));
  await assert.rejects(verify(staged,f),/Included manifest differs/);
});
test('manual candidate preparation requires a complete passed quality report of the same Git revision',()=>{
  const results=qualityPlan('full').map(s=>({id:s.id,status:'passed'}));
  const report={revision,mode:'full',verdict:'automated-passed',results};
  assert.doesNotThrow(()=>assertPassedQuality(report,revision));
  for(const invalid of [
    {...report,revision:'b'.repeat(40)},
    {...report,mode:'quick'},
    {...report,verdict:'targeted-passed'},
    {...report,results:results.slice(1)},
    {...report,results:[...results,results[0]]},
    {...report,results:results.map((r,i)=>i===0?{...r,status:'skipped'}:r)},
  ]) assert.throws(()=>assertPassedQuality(invalid,revision),/Full quality report/);
});
