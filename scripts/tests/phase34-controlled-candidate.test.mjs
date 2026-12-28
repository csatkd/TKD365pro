import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp,mkdir,writeFile,readFile,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join,resolve,dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { classifySqlPath,sqlWarnings,parseSqlTree,gitBlobSha,inventorySqlSources,sha256 } from '../release/candidate-sql-inventory.mjs';
import { projectBuildEnvironment,candidateIsolationFindings,assertStagingPrerequisites,verifyControlledCandidate } from '../release/controlled-candidate.mjs';
import { syntheticLayout } from '../release/staging-layout-fixtures.mjs';
import { qualityPlan } from '../quality/plan.mjs';
const revision='a'.repeat(40),target='vps',options={revision,target,fixture:true};
const fresh=()=>syntheticLayout(revision,target);
const path1='.migration-backup/supabase/migrations/20260406144357_tkd_auth.sql',path2='supabase/fixes/20261222_queue_production.sql';
const tree=(path,sha='b'.repeat(40),mode='100644')=>mode+' blob '+sha+'\t'+path+'\0';
const reports=()=>{
 const plan=qualityPlan('full');
 return {quality:{revision,mode:'full',verdict:'automated-passed',results:plan.map(p=>({id:p.id,status:'passed'}))},staging:{revision,scope:'synthetic-ci-only',status:'staging-kits-verified',publication:'blocked',realDataPilot:'blocked',stagingApproval:'not-granted',liveConnections:0,humanApprovals:0,results:['vps','cpanel'].map(target=>({target,blankLayout:'blocked',syntheticLayout:'configuration-reviewable',productionRestoreMixup:'blocked'}))}};
};
test('build projection excludes all inherited secrets and private API values',()=>{
 const layout=fresh(),env=projectBuildEnvironment(layout,{PATH:'/bin',HOME:'/tmp',VITE_SECRET:'private',SUPABASE_SERVICE_ROLE_KEY:'secret',NODE_OPTIONS:'--require malicious',RESEND_API_KEY:'private',DATABASE_URL:'private'},options);
 assert.equal(env.web.VITE_SUPABASE_ANON_KEY,layout.web.VITE_SUPABASE_ANON_KEY);assert.equal(env.audit.SUPABASE_ANON_KEY,layout.web.VITE_SUPABASE_ANON_KEY);assert.equal(env.api.NODE_ENV,'production');
 assert.equal(env.api.VITE_SUPABASE_ANON_KEY,undefined);
 for(const part of Object.values(env))for(const key of ['VITE_SECRET','SUPABASE_SERVICE_ROLE_KEY','NODE_OPTIONS','RESEND_API_KEY','DATABASE_URL'])assert.equal(part[key],undefined);
 assert.doesNotMatch(JSON.stringify(env),/syntheticServer/);
});
test('build projection refuses mixups before compile and no fixture in operator mode',()=>{
 const f=fresh();f.topology.restore.projectRef=f.topology.production.projectRef;
 assert.throws(()=>projectBuildEnvironment(f,{},options));assert.throws(()=>projectBuildEnvironment(fresh(),{},{revision,target}));
});
test('candidate isolation detects declared secrets and other canonical project hosts, not public key',()=>{
 const f=fresh();assert.deepEqual(candidateIsolationFindings(Buffer.from(f.web.VITE_SUPABASE_ANON_KEY),f),[]);
 assert.deepEqual(candidateIsolationFindings(Buffer.from(f.api.SUPABASE_SERVICE_ROLE_KEY),f),['DECLARED_PRIVATE_CREDENTIAL_FOUND']);
 assert.deepEqual(candidateIsolationFindings(Buffer.from(f.topology.restore.projectRef+'.supabase.co'),f),['OTHER_PROJECT_HOST_FOUND']);
 assert.deepEqual(candidateIsolationFindings(Buffer.from(f.api.SUPABASE_URL),f),[]);
});
test('SQL metadata classifies variants and demo labels without claiming applicability',()=>{
 assert.equal(classifySqlPath(path1).group,'historical');assert.equal(classifySqlPath(path2).variant,'production-specific');
 assert.equal(classifySqlPath('supabase/fixes/20261213_seed_demo_competition.sql').dataNameWarning,true);
 assert.equal(classifySqlPath('supabase/fixes/20261224_score_development.sql').variant,'development-specific');
 assert.equal(classifySqlPath(path1).disposition,'manual-review-required');
 assert.throws(()=>classifySqlPath('supabase/fixes/../bad.sql'));
});
test('lexical SQL warnings flag changes, security, auth without exposing literals',()=>{
 const w=sqlWarnings("INSERT INTO auth.users VALUES ('private@example.invalid'); DROP TABLE public.foo; GRANT SELECT ON public.foo TO authenticated;");
 assert.deepEqual(w,['DATA_CHANGE','DESTRUCTIVE_DDL','SECURITY_OR_PRIVILEGES','AUTH_OR_STORAGE']);assert.doesNotMatch(JSON.stringify(w),/private/);
});
test('committed SQL inventory parser refuses links, duplicate paths and invalid/missing groups',()=>{
 const good=Buffer.from(tree(path2)+tree(path1));assert.equal(parseSqlTree(good).length,2);
 for(const x of [tree(path1),tree(path1)+tree(path2)+tree(path2),tree(path1)+tree(path2,'c'.repeat(40),'120000'),tree(path1)+tree('supabase/fixes/../secret.sql')])assert.throws(()=>parseSqlTree(Buffer.from(x)));
 assert.equal(gitBlobSha(Buffer.from('test\n')),'9daeafb9864cf43055ae93beb0afd6c7d144bfa4');
});
test('SQL inventory matches real checked-out sources by git blob, counts both groups and no SQL contents',async()=>{
 const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..'),r=spawnSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'});
 const result=await inventorySqlSources(root,r.stdout.trim());
 assert.ok(result.summary.historical>200);assert.ok(result.summary.fixes>50);assert.equal(result.files.length,result.summary.historical+result.summary.fixes);
 assert.equal(result.applicationOrder,'not-determined');assert.equal(result.migrationApproval,'not-granted');assert.ok(result.files.every(f=>f.sha256.length===64&&f.blob.length===40&&!Object.hasOwn(f,'sql')));
});
test('SQL inventory detects worktree modification against immutable git tree',async()=>{
 const root=await mkdtemp(join(tmpdir(),'tkd365-sql-inventory-'));
 try{
  const git=(...args)=>{const r=spawnSync('git',args,{cwd:root,encoding:'utf8'});assert.equal(r.status,0);return r.stdout.trim();};
  git('init','-q');git('config','user.name','Fixture');git('config','user.email','fixture@example.invalid');
  for(const p of [path1,path2]){await mkdir(dirname(join(root,p)),{recursive:true});await writeFile(join(root,p),'SELECT 1;\n');}
  git('add','.');git('commit','-qm','fixture');const sha=git('rev-parse','HEAD');
  assert.equal((await inventorySqlSources(root,sha)).files.length,2);await writeFile(join(root,path2),'SELECT 2;\n');await assert.rejects(inventorySqlSources(root,sha));
 }finally{await rm(root,{recursive:true,force:true});}
});
test('candidate prerequisite refuses incomplete/foreign/live or fabricated approvals',()=>{
 const {quality,staging}=reports();assert.doesNotThrow(()=>assertStagingPrerequisites(quality,staging,revision));
 const incomplete={...quality,results:quality.results.slice(0,-1)};assert.throws(()=>assertStagingPrerequisites(incomplete,staging,revision));assert.doesNotThrow(()=>assertStagingPrerequisites(incomplete,staging,revision,{interim:true}));
 for(const s of [{...staging,liveConnections:1},{...staging,humanApprovals:1},{...staging,revision:'b'.repeat(40)},{...staging,results:staging.results.slice(0,1)}])assert.throws(()=>assertStagingPrerequisites(quality,s,revision));
});
test('independent transfer proof cannot promote synthetic candidate or accept altered proof',async()=>{
 const root=await mkdtemp(join(tmpdir(),'tkd365-candidate-evidence-'));
 try{
  const handoff=join(root,'handoff'),evidence=join(root,'proof');await mkdir(handoff);await mkdir(evidence);
  const {quality,staging}=reports(),sql={revision,status:'inventory-complete',scope:'committed-sql-inventory-only',migrationApproval:'not-granted',applicationOrder:'not-determined',files:[]},manifest={};
  const docs={'quality-report.json':quality,'staging-report.json':staging,'sql-inventory.json':sql,'release-artifacts.json':manifest},digests={};
  for(const [name,value] of Object.entries(docs)){const bytes=Buffer.from(JSON.stringify(value));await writeFile(join(evidence,name),bytes);digests[{'quality-report.json':'quality','staging-report.json':'staging','sql-inventory.json':'sql','release-artifacts.json':'manifest'}[name]]=sha256(bytes);}
  const record={schema:1,revision,target,scope:'synthetic-candidate-never-publish',status:'candidate-prepared',handoffName:'handoff',digests,publicBuildBinding:'b'.repeat(64),publication:'blocked',realDataPilot:'blocked',stagingApproval:'not-granted',migrationApproval:'not-granted'};
  await writeFile(join(evidence,'candidate-record.json'),JSON.stringify(record));
  await assert.rejects(verifyControlledCandidate({handoff,originalEvidence:evidence,revision,target}),/record refused/);
  await writeFile(join(evidence,'sql-inventory.json'),'{}');await assert.rejects(verifyControlledCandidate({handoff,originalEvidence:evidence,revision,target,fixture:true}),/digest mismatch/);
 }finally{await rm(root,{recursive:true,force:true});}
});
