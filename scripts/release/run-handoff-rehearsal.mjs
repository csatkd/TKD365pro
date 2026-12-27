// CI-only fixture: stage exact compiled files outside the checkout, start the
// copied API on loopback with sanitized synthetic environment, verify, remove.
import { createServer } from 'node:net';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { prepareHandoff, verifyHandoff } from './release-handoff.mjs';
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
async function smokeApi(directory){
  const port=await freePort();
  const child=spawn(process.execPath,['--enable-source-maps',join(directory,'api','index.mjs')],{
    cwd:join(directory,'api'),env:{...qualityEnvironment(process.env,true,guard),PORT:String(port),TKD365_BIND_HOST:'127.0.0.1'},
    stdio:'ignore',
  });
  let exited=false;
  const exit=new Promise(resolve=>{
    child.once('exit',()=>{exited=true;resolve();});
    child.once('error',()=>{exited=true;resolve();});
  });
  try{
    const base='http://127.0.0.1:'+port;
    let healthy=false;
    const deadline=Date.now()+15000;
    while(!exited && Date.now()<deadline){
      try{
        const res=await fetch(base+'/api/healthz',{signal:AbortSignal.timeout(1000),redirect:'error'});
        if(res.status===200 && (await res.json()).status==='ok'){healthy=true;break;}
      }catch{/* process may still be starting */}
      await delay(150);
    }
    if(!healthy || exited) throw new Error('Staged API did not pass the loopback health check.');
    const retired=await fetch(base+'/api/ai/chat-completion',{
      method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({fixture:true}),
      signal:AbortSignal.timeout(3000),redirect:'error',
    });
    if(retired.status!==404 || exited) throw new Error('Retired route is not confirmed absent in the staged API.');
    const unknown=await fetch(base+'/api/__handoff_missing__',{signal:AbortSignal.timeout(3000),redirect:'error'});
    if(unknown.status!==404 || exited) throw new Error('Unknown API route did not return 404.');
    return {health:200,retiredRoute:404,unknownRoute:404,scope:'loopback, synthetic configuration; no database readiness assertion'};
  }finally{
    if(!exited){
      child.kill('SIGTERM');
      await Promise.race([exit,delay(1500)]);
      if(!exited){child.kill('SIGKILL');await Promise.race([exit,delay(1500)]);}
    }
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
  const checks=await smokeApi(staged.directory);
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
