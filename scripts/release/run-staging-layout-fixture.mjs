// CI only: build both blank kits and rehearse strict split configuration
// solely with reserved synthetic labels. No real credentials or site calls.
import assert from 'node:assert/strict';
import { readFile,writeFile,mkdtemp,mkdir,rm } from 'node:fs/promises';
import { dirname,resolve,join,basename } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { FIXTURE_ORIGIN,FIXTURE_KEY } from '../quality/plan.mjs';
import { assertInstitutionalPrerequisites,createStagingKit,reviewStagingDirectory,buildOverridesAbsent } from './staging-isolation.mjs';
import { syntheticLayout,asStrictEnv } from './staging-layout-fixtures.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..'),out=join(root,'quality-results/full');
let scratch;
try{
 if(process.env.SUPABASE_URL!==FIXTURE_ORIGIN||process.env.SUPABASE_ANON_KEY!==FIXTURE_KEY||process.env.VITE_SUPABASE_URL!==FIXTURE_ORIGIN||process.env.VITE_SUPABASE_ANON_KEY!==FIXTURE_KEY)throw Error('Fixture required');
 const quality=JSON.parse(await readFile(join(out,'report.json'),'utf8')),revision=quality.revision;
 const institutional=JSON.parse(await readFile(join(out,'phase32-institutional-rehearsal.json'),'utf8'));
 assertInstitutionalPrerequisites(quality,institutional,revision,{interim:true});
 assert.equal(await buildOverridesAbsent(root),true);
 const parent=await mkdtemp(join(out,'phase33-staging-'));
 scratch=await mkdtemp(join(tmpdir(),'tkd365-layout-fixture-'));
 const results=[];
 for(const target of ['cpanel','vps']){
  const kit=await createStagingKit(join(parent,target),{revision,target});
  const input=join(scratch,target);await mkdir(input,{mode:0o700});
  const blank=JSON.parse(await readFile(join(parent,target,'topologie.example.json'),'utf8'));
  await writeFile(join(input,'topologie.json'),JSON.stringify(blank),{mode:0o600});
  for(const name of ['web','api'])await writeFile(join(input,name+'.env'),await readFile(join(parent,target,name+'.env.example')),{mode:0o600});
  const options={revision,target,fixture:true};
  const blankResult=await reviewStagingDirectory(input,options);assert.equal(blankResult.status,'blocked');
  const {topology,web,api}=syntheticLayout(revision,target);
  await writeFile(join(input,'topologie.json'),JSON.stringify(topology));
  await writeFile(join(input,'web.env'),asStrictEnv(web));
  await writeFile(join(input,'api.env'),asStrictEnv(api));
  const synthetic=await reviewStagingDirectory(input,options);
  assert.equal(synthetic.status,'configuration-reviewable');
  assert.equal(synthetic.stagingApproval,'not-granted');assert.equal(synthetic.publication,'blocked');
  api.CRON_SECRET='abc123XYZ_'.repeat(5);
  await writeFile(join(input,'api.env'),asStrictEnv(api));
  const secretOnly=await reviewStagingDirectory(input,options);assert.equal(secretOnly.status,'blocked');
  api.TKD365_CRON_USER_ID='a1000000-0000-0000-0000-000000000001';
  await writeFile(join(input,'api.env'),asStrictEnv(api));
  const pinnedCron=await reviewStagingDirectory(input,options);assert.equal(pinnedCron.status,'configuration-reviewable');
  delete api.CRON_SECRET;delete api.TKD365_CRON_USER_ID;
  await writeFile(join(input,'api.env'),asStrictEnv(api));
  topology.restore.projectRef=topology.production.projectRef;
  await writeFile(join(input,'topologie.json'),JSON.stringify(topology));
  const mixed=await reviewStagingDirectory(input,options);assert.equal(mixed.status,'blocked');
  results.push({target,files:kit.files,tasks:kit.tasks,checks:synthetic.checks.length,baselineChecks:synthetic.baselineChecks.length,blankLayout:blankResult.status,syntheticLayout:synthetic.status,productionRestoreMixup:mixed.status,secretOnlyCron:secretOnly.status,pinnedCron:pinnedCron.status});
 }
 const report={revision,scope:'synthetic-ci-only',status:'staging-kits-verified',kitDirectory:basename(parent),results,liveConnections:0,humanApprovals:0,publication:'blocked',realDataPilot:'blocked',stagingApproval:'not-granted'};
 await writeFile(join(out,'phase33-staging-layout.json'),JSON.stringify(report,null,2)+'\n',{mode:0o600});
 console.log('PHASE33_STAGING_LAYOUT_PASSED',JSON.stringify(report));
}catch{console.error('Phase 33 staging layout rehearsal not confirmed; no environment approved.');process.exitCode=1;}
finally{if(scratch)await rm(scratch,{recursive:true,force:true});}
