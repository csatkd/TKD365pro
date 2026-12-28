import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, cp, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { verifyPrivateObjectRestore } from '../release/private-object-restore.mjs';
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const bucket='athlete-certificates',club='club-registration-docs';
const fixtures=[{bucket,path:'fixture-athlete/medical/a.pdf',data:Buffer.from('%PDF-1.7\nSynthetic data\n%%EOF')},{bucket:club,path:'fixture-club/licence/b.pdf',data:Buffer.from('%PDF-1.7\nSynthetic club\n%%EOF')}];
async function rehearsal(t){
  const dir=await mkdtemp(path.join(tmpdir(),'tkd365-phase27-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const source=path.join(dir,'source'),restore=path.join(dir,'restored');
  for(const f of fixtures){const name=path.join(source,f.bucket,f.path);await mkdir(path.dirname(name),{recursive:true,mode:0o700});await writeFile(name,f.data,{mode:0o600});}
  const manifest={schema:1,scope:'synthetic',objects:fixtures.map(f=>({bucket:f.bucket,path:f.path,bytes:f.data.length,sha256:digest(f.data)}))};
  await cp(source,restore,{recursive:true,errorOnExist:true,force:false});
  return {restore,source,manifest,first:path.join(restore,bucket,fixtures[0].path)};
}
test('synthetic private object restore verifies complete independent inventory and exact bytes',async t=>{
  const {restore,manifest}=await rehearsal(t);
  const result=await verifyPrivateObjectRestore(restore,manifest);
  assert.deepEqual(result,{scope:'synthetic',verified:2,totalBytes:fixtures.reduce((n,f)=>n+f.data.length,0),status:'exact-bytes-verified',publication:'blocked'});
  console.log('PHASE27_BINARY_RESTORE_PASSED',JSON.stringify(result));
});
test('same-length byte changes, missing and additional objects block restore',async t=>{
  const {restore,manifest,first}=await rehearsal(t);
  const changed=Buffer.from(fixtures[0].data);changed[9]^=1;await writeFile(first,changed);
  await assert.rejects(verifyPrivateObjectRestore(restore,manifest),/mismatch/);
  await rm(first);await assert.rejects(verifyPrivateObjectRestore(restore,manifest),/mismatch/);
  await writeFile(first,fixtures[0].data);await writeFile(path.join(restore,'unexpected.txt'),'synthetic');
  await assert.rejects(verifyPrivateObjectRestore(restore,manifest),/mismatch/);
});
test('unsafe references, duplicate records, public bucket and symlink fail closed',async t=>{
  const {restore,source,manifest,first}=await rehearsal(t);
  for(const objects of [[{...manifest.objects[0],path:'../escape'}],[{...manifest.objects[0],bucket:'public'}],[manifest.objects[0],manifest.objects[0]],[{...manifest.objects[0],bytes:51*1024*1024}]])
    await assert.rejects(verifyPrivateObjectRestore(restore,{...manifest,objects}),/mismatch/);
  await rm(first);await symlink(path.join(source,bucket,fixtures[0].path),first);
  await assert.rejects(verifyPrivateObjectRestore(restore,manifest),/mismatch/);
});

test('workflow effects are fixed registry calls, never HTTP calls to a request-derived destination',async()=>{
  const {readFile}=await import('node:fs/promises');
  const route=await readFile(new URL('../../artifacts/api-server/src/legacy/routes/competition/workflow-transition/route.ts',import.meta.url),'utf8');
  const dispatch=await readFile(new URL('../../artifacts/api-server/src/legacy/workflowEffects.ts',import.meta.url),'utf8');
  assert.equal((route.match(/await runWorkflowEffect\(req,/g)??[]).length,6);
  assert.doesNotMatch(route,/await fetch\(|getSiteUrl\(/);
  assert.match(dispatch,/enforceRoutePolicy\(request,resolvePolicy\(route.policy,'POST'\)\)/);
  assert.doesNotMatch(dispatch,/\bfetch\(/);
  assert.match(dispatch,/EFFECTS.includes\(effect\)/);
});
