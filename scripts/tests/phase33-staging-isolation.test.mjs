import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp,mkdir,writeFile,readFile,rm,symlink,chmod } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createStagingKit,emptyTopology,evaluateStagingLayout,parseStrictEnv,reviewStagingDirectory,buildOverridesAbsent,outsideCheckout,assertInstitutionalPrerequisites } from '../release/staging-isolation.mjs';
import { syntheticLayout,asStrictEnv } from '../release/staging-layout-fixtures.mjs';
import { qualityPlan } from '../quality/plan.mjs';
const revision='a'.repeat(40),opts={revision,target:'vps',fixture:true};
const evalFixture=(f,options=opts)=>evaluateStagingLayout(f.topology,f.web,f.api,options);
const fresh=()=>syntheticLayout(revision,'vps');
test('both target layouts pass only structural synthetic review, never deployment',()=>{
 for(const target of ['cpanel','vps']){
  const f=syntheticLayout(revision,target),r=evalFixture(f,{revision,target,fixture:true});
  assert.equal(r.status,'configuration-reviewable');assert.equal(r.checks.length,16);assert.equal(r.baselineChecks.length,15);assert.equal(r.stagingApproval,'not-granted');
  assert.equal(r.publication,'blocked');assert.equal(r.realDataPilot,'blocked');assert.doesNotMatch(JSON.stringify(r),/syntheticPublic|syntheticServer|supabase\.co|example\.invalid|\/srv\//);
 }
});
test('blank topology cannot approve or reveal values',()=>{
 const f=fresh();f.topology=emptyTopology(revision,'vps');assert.equal(evalFixture(f).status,'blocked');
});
test('project references all distinct, no alias/cross-environment site or wrong ref',()=>{
 for(const mutate of [f=>f.topology.restore.projectRef=f.topology.production.projectRef,f=>f.topology.staging.projectRef=f.topology.production.projectRef,f=>f.topology.staging.projectRef='https://alias.test',f=>f.topology.staging.site=f.topology.production.site,f=>f.topology.production.site='https://'+f.topology.production.projectRef+'.supabase.co',f=>f.topology.staging.site+=':443',f=>f.topology.staging.site='https://127.0.0.1',f=>f.topology.development={mode:'separate-cloud',site:'https://dev.example.invalid',projectRef:f.topology.staging.projectRef}]){
  const f=fresh();mutate(f);assert.equal(evalFixture(f).status,'blocked');
 }
 const f=fresh();f.topology.development={mode:'separate-cloud',site:'https://dev.example.invalid',projectRef:'developabc1234567890'};assert.equal(evalFixture(f).status,'configuration-reviewable');
});
test('operator mode rejects reserved fixture origins; revision and target mismatches refused',()=>{
 assert.equal(evalFixture(fresh(),{revision,target:'vps'}).status,'blocked');
 const f=fresh();f.topology.revision='b'.repeat(40);assert.equal(evalFixture(f).status,'blocked');
 assert.equal(evalFixture(fresh(),{...opts,target:'cpanel'}).status,'blocked');
});
test('runtime account and paths cannot overlap, escape, or expose private roots below web',()=>{
 for(const mutate of [f=>f.topology.hosting.staging.account='root',f=>f.topology.hosting.staging.account=f.topology.hosting.production.account,f=>f.topology.hosting.staging.apiRoot=f.topology.hosting.staging.webRoot+'/api',f=>f.topology.hosting.staging.backupRoot=f.topology.hosting.production.backupRoot,f=>f.topology.hosting.staging.secretRoot='/srv/tkd365/../private',f=>f.topology.hosting.staging.secretRoot='/tmp/private']){
  const f=fresh();mutate(f);assert.equal(evalFixture(f).status,'blocked');
 }
});
test('strict variable inventories prevent privileged browser key, telemetry, database and mail',()=>{
 for(const mutate of [f=>f.web.VITE_TOKEN=f.api.SUPABASE_SERVICE_ROLE_KEY,f=>f.web.SUPABASE_SERVICE_ROLE_KEY=f.api.SUPABASE_SERVICE_ROLE_KEY,f=>f.api.RESEND_API_KEY='secret',f=>f.api.SUPABASE_DB_URL='private',f=>f.web.VITE_GA_MEASUREMENT_ID='G-1234',f=>f.api.UNKNOWN='private',f=>delete f.web.BASE_PATH,f=>f.api.CORS_ORIGINS='https://production.example.invalid',f=>f.api.TKD365_BIND_HOST='0.0.0.0',f=>f.web.PORT='5000']){
  const f=fresh();mutate(f);const r=evalFixture(f);assert.equal(r.status,'blocked');assert.doesNotMatch(JSON.stringify(r),/syntheticServer|production\.example|G-1234/);
 }
});
test('secret reuse, placeholder, weak PSS token, privileged key or production JWT blocked',()=>{
 const legacy=(ref,role)=>'eyJhbGciOiJIUzI1NiJ9.'+Buffer.from(JSON.stringify({ref,role})).toString('base64url')+'.fixture-signature';
 for(const mutate of [f=>f.api.PSS_WEBHOOK_API_KEY='short',f=>f.api.SESSION_SECRET='A'.repeat(48),f=>f.api.SUPABASE_SERVICE_ROLE_KEY=f.api.SUPABASE_ANON_KEY,f=>f.api.SUPABASE_SERVICE_ROLE_KEY=legacy(f.topology.production.projectRef,'service_role'),f=>f.api.SUPABASE_SERVICE_ROLE_KEY='REPLACE_SERVER_KEY',f=>{f.api.PSS_WEBHOOK_API_KEY=f.api.CRON_SECRET='abc123XYZ_'.repeat(5);}]){const f=fresh();mutate(f);assert.equal(evalFixture(f).status,'blocked');}
 const f=fresh();f.api.PSS_WEBHOOK_API_KEY='abc123XYZ_'.repeat(5);assert.equal(evalFixture(f).status,'configuration-reviewable');
});
test('dotenv grammar refuses duplicate, indirection, multiline, shell, blank and quoting',()=>{
 assert.deepEqual({...parseStrictEnv('# comment\nKEY=abc-123\r\nURL=https://demo.example.invalid\n')},{KEY:'abc-123',URL:'https://demo.example.invalid'});
 for(const text of ['A=x\nA=y','A=$(touch /tmp/test)','A=${B}','export A=x','A="x"','A=','A=x #comment','A=x\\\ny','A=x\u0000','\ufeffA=x'])assert.throws(()=>parseStrictEnv(text));
});
test('private directory reviewer refuses symlink and non-private input; kit never overwrites',async()=>{
 const root=await mkdtemp(join(tmpdir(),'tkd365-layout-test-'));
 try{
  const kit=join(root,'kit');assert.equal((await createStagingKit(kit,opts)).files,4);await assert.rejects(createStagingKit(kit,opts));
  assert.match(await readFile(join(kit,'web.env.example'),'utf8'),/REPLACE_PUBLIC_KEY/);
  const input=join(root,'input');await mkdir(input,{mode:0o700});const f=fresh();
  for(const [name,value] of [['topologie.json',JSON.stringify(f.topology)],['web.env',asStrictEnv(f.web)],['api.env',asStrictEnv(f.api)]])await writeFile(join(input,name),value,{mode:0o600});
  assert.equal((await reviewStagingDirectory(input,opts)).status,'configuration-reviewable');
  if(process.platform!=='win32'){await chmod(join(input,'api.env'),0o644);await assert.rejects(reviewStagingDirectory(input,opts));}
  await rm(join(input,'web.env'));await symlink(join(input,'api.env'),join(input,'web.env'));await assert.rejects(reviewStagingDirectory(input,opts));
  await assert.rejects(outsideCheckout(root,input,{existing:true}));
 }finally{await rm(root,{recursive:true,force:true});}
});
test('dotenv override detection checks existence and never reads contents',async()=>{
 const root=await mkdtemp(join(tmpdir(),'tkd365-layout-overrides-'));
 try{await mkdir(join(root,'artifacts/tkd365pro'),{recursive:true});assert.equal(await buildOverridesAbsent(root),true);await writeFile(join(root,'artifacts/tkd365pro/.env.production.local'),'PRIVATE=not-read');assert.equal(await buildOverridesAbsent(root),false);}finally{await rm(root,{recursive:true,force:true});}
});
test('institutional prerequisite keeps blank human review; no fabricated approval',()=>{
 const plan=qualityPlan('full'),quality={revision,mode:'full',verdict:'automated-passed',results:plan.map(p=>({id:p.id,status:'passed'}))};
 const report={revision,scope:'synthetic-ci-only',status:'institutional-kit-verified',blankRegister:'review-incomplete',humanObservations:0,publication:'blocked',realDataPilot:'blocked',stagingApproval:'not-granted'};
 assert.doesNotThrow(()=>assertInstitutionalPrerequisites(quality,report,revision));
 assert.throws(()=>assertInstitutionalPrerequisites(quality,{...report,humanObservations:1},revision));
 const interim={...quality,results:quality.results.slice(0,plan.findIndex(x=>x.id==='staging-layout-fixture'))};assert.doesNotThrow(()=>assertInstitutionalPrerequisites(interim,report,revision,{interim:true}));assert.throws(()=>assertInstitutionalPrerequisites(interim,report,revision));
});
