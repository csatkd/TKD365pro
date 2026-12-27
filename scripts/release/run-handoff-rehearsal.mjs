// CI-only fixture: stage exact compiled files outside the checkout, start the
// copied API on loopback with sanitized synthetic environment, verify, remove.
import { createServer } from 'node:net';
import { createHash } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { prepareHandoff, verifyHandoff } from './release-handoff.mjs';
import { startFixtureGateway } from './loopback-gateway.mjs';
import { qualityEnvironment, FIXTURE_ORIGIN, FIXTURE_KEY } from '../quality/plan.mjs';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const guard=fileURLToPath(new URL('../quality/guard-local-network.mjs',import.meta.url));
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function freePort(){
  const server=createServer();
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  const {port}=server.address();
  await new Promise((resolve,reject)=>server.close(err=>err?reject(err):resolve()));
  return port;
}
function launchApi(directory,port){
  const child=spawn(process.execPath,['--enable-source-maps',join(directory,'api','index.mjs')],{
    cwd:join(directory,'api'),env:{...qualityEnvironment(process.env,true,guard),PORT:String(port),TKD365_BIND_HOST:'127.0.0.1'},
    stdio:'ignore',
  });
  let exited=false;
  const exit=new Promise(resolve=>{
    child.once('exit',()=>{exited=true;resolve();});
    child.once('error',()=>{exited=true;resolve();});
  });
  return {
    get exited(){return exited;},
    async stop(){
      if(exited)return;
      child.kill('SIGTERM');await Promise.race([exit,delay(1500)]);
      if(!exited){child.kill('SIGKILL');await Promise.race([exit,delay(1500)]);}
      if(!exited)throw Error('Fixture API did not stop.');
    },
  };
}
const get=(base,p,options={})=>fetch(base+p,{signal:AbortSignal.timeout(3000),redirect:'error',...options});
async function waitHealth(base,process){
  const deadline=Date.now()+15000;
  while(!process.exited&&Date.now()<deadline){
    try{
      const response=await get(base,'/api/healthz');
      if(response.status===200&&(await response.json()).status==='ok')return;
      await response.body?.cancel().catch(()=>{});
    }catch{/* startup */}
    await delay(150);
  }
  throw Error('Fixture API did not pass health check.');
}
async function expectStatus(base,p,status,options){
  const response=await get(base,p,options);
  if(response.status!==status)throw Error('Unexpected fixture HTTP status: '+response.status+' (expected '+status+')');
  await response.body?.cancel();
  return response.status;
}
async function expectWeb(base,p,contentType){
  const response=await get(base,p);
  if(response.status!==200||!(response.headers.get('content-type')??'').includes(contentType)||!response.headers.get('cache-control')?.includes('must-revalidate'))
    throw Error('Fixture static route or cache policy failed.');
  return response;
}
async function smokeApi(directory,trustedManifest){
  const port=await freePort(),direct='http://127.0.0.1:'+port;
  let child=launchApi(directory,port),gateway;
  try{
    await waitHealth(direct,child);
    gateway=await startFixtureGateway({directory,trustedManifest,revision:trustedManifest.revision,apiPort:port});
    const base=gateway.origin;
    await waitHealth(base,child);
    const landing=await expectWeb(base,'/','text/html');
    const html=await landing.text();
    const deep=await expectWeb(base,'/competition-command-center','text/html');
    if(!html.includes('id="root"')||await deep.text()!==html)throw Error('SPA fallback does not match entrypoint.');
    const manifest=await expectWeb(base,'/manifest.json','application/json');await manifest.json();
    const sw=await expectWeb(base,'/sw.js','javascript');await sw.text();
    const asset=trustedManifest.web.files.find(f=>/^assets\/.+\.js$/.test(f.path));
    if(!asset)throw Error('Fixture JS asset absent.');
    const assetPath='/'+asset.path.split('/').map(encodeURIComponent).join('/');
    const script=await expectWeb(base,assetPath,'javascript');
    if(createHash('sha256').update(Buffer.from(await script.arrayBuffer())).digest('hex')!==asset.sha256)throw Error('Gateway asset digest differs.');
    const head=await get(base,assetPath,{method:'HEAD'});
    if(head.status!==200||Number(head.headers.get('content-length'))!==asset.bytes||(await head.arrayBuffer()).byteLength!==0)throw Error('Fixture HEAD response failed.');
    const retired=await expectStatus(base,'/api/ai/chat-completion',404,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({fixture:true})});
    const unknown=await expectStatus(base,'/api/__handoff_missing__',404);
    for(const denied of ['/assets/__phase17_missing__.js','/.env','/release-artifacts.json','/api/index.mjs','/rest/v1/competitions'])await expectStatus(base,denied,404);
    await expectStatus(base,'/competition-command-center',405,{method:'POST',body:'fixture'});
    await child.stop();
    const outage=await expectStatus(base,'/api/healthz',502);
    const cached=await expectWeb(base,'/competition-command-center','text/html');
    if(await cached.text()!==html)throw Error('SPA not available during API outage.');
    child=launchApi(directory,port);
    await waitHealth(direct,child);await waitHealth(base,child);
    return {health:200,retiredRoute:retired,unknownRoute:unknown,
      gateway:{sameOrigin:true,spaFallback:200,assetSha256Verified:true,headVerified:true,cacheRevalidation:true,deniedPaths:5,staticMethodRejected:405,apiDuringOutage:outage,webDuringOutage:200,apiAfterRestart:200},
      scope:'loopback, synthetic configuration; no database or hosting readiness assertion'};
  }finally{
    try{await gateway?.close();}finally{await child.stop();}
  }
}
let scratch;
try{
  // This entrypoint never accepts a candidate or forwards its environment.
  if(process.env.VITE_SUPABASE_URL!==FIXTURE_ORIGIN || process.env.SUPABASE_URL!==FIXTURE_ORIGIN
    || process.env.VITE_SUPABASE_ANON_KEY!==FIXTURE_KEY || process.env.SUPABASE_ANON_KEY!==FIXTURE_KEY)
    throw new Error('Fixture configuration required.');
  const trustedManifest=JSON.parse(await readFile(resolve(root,'quality-results/full/release-artifacts.json'),'utf8'));
  const git=spawnSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'});
  if(git.status!==0 || git.stdout.trim()!==trustedManifest.revision) throw new Error('Fixture manifest revision mismatch.');
  scratch=await mkdtemp(join(tmpdir(),'tkd365-handoff-'));
  const staged=await prepareHandoff({
    webDir:resolve(root,'artifacts/tkd365pro/dist/public'),apiDir:resolve(root,'artifacts/api-server/dist'),
    outputParent:scratch,trustedManifest,revision:trustedManifest.revision,mode:'fixture',env:process.env,
  });
  const verification=await verifyHandoff({directory:staged.directory,trustedManifest,revision:trustedManifest.revision,mode:'fixture'});
  const checks=await smokeApi(staged.directory,trustedManifest);
  const report={...verification,checks,publication:'blocked',fixtureOnly:true};
  await writeFile(resolve(root,'quality-results/full/handoff-rehearsal.json'),JSON.stringify(report,null,2)+'\n',{mode:0o600});
  console.log('HANDOFF_FIXTURE_PASSED',JSON.stringify(report));
}catch(error){
  // The rehearsal has only synthetic configuration; report a bounded static
  // diagnosis, without logging process output or environment contents.
  console.error('HANDOFF_FIXTURE_FAILED',error instanceof Error ? error.message : 'Unknown failure');
  process.exitCode=1;
}finally{
  if(scratch)await rm(scratch,{recursive:true,force:true});
}
