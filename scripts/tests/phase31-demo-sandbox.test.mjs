import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp,mkdir,writeFile,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { request as httpRequest } from 'node:http';
import { demoScenes,demoStaticRoute,demoRequest,demoIdentity,startDemoServer } from '../demo/demo-sandbox.mjs';
import { auditArtifacts } from '../release/artifact-audit.mjs';
import { prepareHandoff } from '../release/release-handoff.mjs';
import { FIXTURE_ORIGIN,FIXTURE_KEY } from '../quality/plan.mjs';
const origin='http://127.0.0.1:5199',revision='a'.repeat(40),files=new Map([['index.html',{}],['assets/main.js',{}],['sw.js',{}]]);
const request=(url,method='GET',role='super_admin',accept='')=>demoRequest({url,method,origin,role,accept,now:Date.parse('2027-01-10T12:00:00Z')});
test('local demo has six bounded scenario profiles and no real account',()=>{
  assert.equal(demoScenes.length,6);assert.equal(new Set(demoScenes.map(s=>s.id)).size,6);
  assert.equal(demoIdentity('guest'),null);assert.throws(()=>demoIdentity('production'));
  const roles=['super_admin','federation','arbitre','inactive'],identities=roles.map(r=>demoIdentity(r));
  assert.equal(new Set(identities.map(i=>i.user.id)).size,4);
  assert.ok(identities.every(i=>i.user.email.endsWith('@example.invalid')&&i.session.refresh_token==='fixture-refresh-token'));
  assert.equal(identities[0].profile.is_super_admin,true);assert.equal(identities[1].profile.is_super_admin,false);assert.equal(identities[2].profile.role,'arbitre');assert.equal(identities[3].profile.is_active,false);
});
test('static server only serves known bytes or ordinary SPA navigation',()=>{
  assert.deepEqual(demoStaticRoute('/assets/main.js','GET',files),{status:200,file:'assets/main.js'});
  assert.deepEqual(demoStaticRoute('/competition-command-center?test=x','GET',files),{status:200,file:'index.html'});
  assert.deepEqual(demoStaticRoute('/','HEAD',files),{status:200,file:'index.html'});
  for(const path of ['/assets/missing.js','/missing.json','/.env','/%2eenv','/API/healthz','/a/../b','/a/%2e%2e/b','/auth/v1/user','/storage/v1/object','//example.invalid/a','/a%2fb%2f%2fbar','/a%5cb','/a%00b','/bad%','https://example.invalid/'])assert.equal(demoStaticRoute(path,'GET',files).status,404,path);
  for(const method of ['POST','PATCH','DELETE','PUT','OPTIONS'])assert.equal(demoStaticRoute('/index.html',method,files).status,405);
});
test('all nonfixture external origins and invalid role requests abort rather than forward',()=>{
  for(const url of ['https://example.invalid/','https://tkd365-ci.invalid.example.invalid/','https://real.supabase.co/rest/v1/a','ws://127.0.0.1:5199','http://127.0.0.1:5200/','file:///etc/passwd','foo'])assert.deepEqual(request(url),{kind:'abort'});
  assert.deepEqual(request(FIXTURE_ORIGIN+'/rest/v1/competitions','GET','production'),{kind:'abort'});
});
test('same-origin API is disabled and browser writes never reach server',()=>{
  assert.equal(request(origin+'/competition-command-center').kind,'local-static');
  assert.equal(request(origin+'/api/read').status,404);
  for(const url of [origin+'/api/pss/webhook',origin+'/sign-up-login-screen',FIXTURE_ORIGIN+'/auth/v1/token',FIXTURE_ORIGIN+'/storage/v1/object',FIXTURE_ORIGIN+'/rest/v1/tatami_sessions'])for(const method of ['POST','PUT','PATCH','DELETE'])assert.equal(request(url,method).status,403);
  assert.equal(request(FIXTURE_ORIGIN+'/rest/v1/rpc/get_my_organizer_access','POST').status,200);
  assert.equal(request(FIXTURE_ORIGIN+'/rest/v1/rpc/get_my_organizer_access','POST','guest').status,403);
});
test('guest and inactive cannot read competition fixture; inactive profile still resolves for the access guard',()=>{
  assert.equal(request(FIXTURE_ORIGIN+'/auth/v1/user','GET','guest').status,401);
  assert.equal(request(FIXTURE_ORIGIN+'/rest/v1/competitions','GET','guest').status,401);
  assert.equal(request(FIXTURE_ORIGIN+'/rest/v1/competitions','GET','inactive').status,403);
  const profile=request(FIXTURE_ORIGIN+'/rest/v1/user_profiles','GET','inactive','application/vnd.pgrst.object+json');
  assert.equal(profile.status,200);assert.equal(profile.data.is_active,false);
});
test('fixture access is fixed, known rows have valid counts, query cannot inject content',()=>{
  const r=request(FIXTURE_ORIGIN+'/rest/v1/tatami_match_slots?query=PRIVATE_MARKER');
  assert.equal(r.status,200);assert.equal(r.headers['content-range'],'0-0/1');assert.equal(r.data[0].red_athlete,'Athlète fictif A');
  assert.doesNotMatch(JSON.stringify(r),/PRIVATE_MARKER/);
  assert.equal(request(FIXTURE_ORIGIN+'/rest/v1/unknown').status,404);
  assert.equal(request(FIXTURE_ORIGIN+'/rest/v1/medical_incidents','HEAD').headers['content-range'],'*/0');
  assert.equal(request(FIXTURE_ORIGIN+'/auth/v1/user','GET','arbitre').data.email,'arbitre@example.invalid');
});
async function handoff(t,mode='fixture'){
  const dir=await mkdtemp(join(tmpdir(),'tkd365-demo-test-'));t.after(()=>rm(dir,{recursive:true,force:true}));
  const webDir=join(dir,'web'),apiDir=join(dir,'api'),outputParent=join(dir,'output');await mkdir(join(webDir,'assets'),{recursive:true});await mkdir(apiDir);await mkdir(outputParent);
  const project=mode==='fixture'?FIXTURE_ORIGIN:'https://syntheticdemo.supabase.co',key=mode==='fixture'?FIXTURE_KEY:'sb_publishable_'+'x'.repeat(32);
  const env={NODE_ENV:'production',PORT:'5199',BASE_PATH:'/',TKD365_EXPECTED_SUPABASE_ORIGIN:project,VITE_SUPABASE_URL:project,SUPABASE_URL:project,VITE_SUPABASE_ANON_KEY:key,SUPABASE_ANON_KEY:key};
  await writeFile(join(webDir,'index.html'),'<html><script src="/assets/main.js"></script><div id="root"></div></html>');
  await writeFile(join(webDir,'manifest.json'),'{}');await writeFile(join(webDir,'sw.js'),'// fixture');
  await writeFile(join(webDir,'assets/main.js'),JSON.stringify([project,key]));await writeFile(join(apiDir,'index.mjs'),'export {};');
  const manifest=await auditArtifacts({webDir,apiDir,mode,env,revision});assert.equal(manifest.status,'passed');
  const staged=await prepareHandoff({webDir,apiDir,outputParent,trustedManifest:manifest,revision,mode,env});
  return {directory:staged.directory,manifest,revision};
}
test('real loopback HTTP only serves verified fixture; blocks API, host spoof, writes and private files',async t=>{
  const fixture=await handoff(t),server=await startDemoServer(fixture);t.after(()=>server.close());
  assert.match(server.origin,/^http:\/\/127\.0\.0\.1:\d+$/);
  const response=await fetch(server.origin+'/competition-command-center');assert.equal(response.status,200);assert.match(await response.text(),/id="root"/);
  assert.equal(response.headers.get('cache-control'),'no-store');assert.equal(response.headers.get('x-tkd365-demo'),'synthetic-read-only');assert.match(response.headers.get('content-security-policy'),/worker-src 'none'/);
  for(const path of ['/api/healthz','/API/healthz','/.env','/assets/missing.js'])assert.equal((await fetch(server.origin+path)).status,404);
  assert.equal((await fetch(server.origin+'/api/pss/webhook',{method:'POST',body:'{}'})).status,405);
  const spoofed=await new Promise((ok,bad)=>{const req=httpRequest(server.origin+'/',{headers:{Host:'wrong.example.invalid'}},res=>{res.resume();res.on('end',()=>ok(res.statusCode));});req.on('error',bad);req.end();});assert.equal(spoofed,421);
  assert.equal((await fetch(server.origin+'/sw.js',{method:'HEAD'})).status,200);
});
test('candidate builds and wrong revisions never start the demonstration',async t=>{
  const candidate=await handoff(t,'candidate');await assert.rejects(startDemoServer(candidate));
  const fixture=await handoff(t);await assert.rejects(startDemoServer({...fixture,revision:'b'.repeat(40)}));
});
test('byte change is refused before start and while serving a running demo',async t=>{
  const fixture=await handoff(t),server=await startDemoServer(fixture);t.after(()=>server.close());
  await writeFile(join(fixture.directory,'web','index.html'),'changed');assert.equal((await fetch(server.origin+'/')).status,503);
  await assert.rejects(startDemoServer(fixture));
});
