// CI-only fixture: stage exact compiled files outside the checkout, start the
// copied API on loopback with sanitized synthetic environment, verify, remove.
import { createServer } from 'node:net';
import { request } from 'node:http';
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
  const token='t'.repeat(43), sentinel='PHASE28_PRIVATE_SYNTHETIC_SENTINEL';
  const child=spawn(process.execPath,['--enable-source-maps',join(directory,'api','index.mjs')],{
    cwd:join(directory,'api'),env:{...qualityEnvironment(process.env,true,guard),PORT:String(port),TKD365_BIND_HOST:'127.0.0.1',TKD365_OPS_TOKEN:token,TKD365_SHUTDOWN_GRACE_MS:'5000'},
    stdio:['ignore','pipe','pipe'],
  });
  let exited=false, logs='', overflow=false;
  for(const stream of [child.stdout,child.stderr])stream.on('data',chunk=>{if(logs.length+chunk.length>262144)overflow=true;else logs+=chunk.toString();});
  const exit=new Promise(resolve=>{
    child.once('close',(code,signal)=>{exited=true;resolve({code,signal});});
    child.once('error',()=>{exited=true;resolve({code:1});});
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
    const get=(path,headers={})=>fetch(base+path,{headers,signal:AbortSignal.timeout(3000),redirect:'error'});
    const auth={Authorization:'Bearer '+token};
    const ready=await get('/api/readyz');
    if(ready.status!==200||(await ready.json()).scope!=='local-process')throw Error('Local readiness not confirmed');
    for(const [path,headers] of [['/api/ops/metrics',{}],['/api/ops/metrics',{Authorization:'Bearer '+'x'.repeat(43)}],['/api/ops/metrics?token='+token,{}]]){
      if((await get(path,headers)).status!==404)throw Error('Operator authorization failed');
    }
    const privatePath=await get('/api/'+sentinel+'?private='+sentinel);
    if(privatePath.status!==404)throw Error('Synthetic path did not return 404');
    const malformed=await fetch(base+'/api/__handoff_missing__',{method:'POST',headers:{'Content-Type':'application/json'},body:'{"fixture":"'+sentinel,signal:AbortSignal.timeout(3000),redirect:'error'});
    if(malformed.status!==400||(await malformed.text()).includes(sentinel))throw Error('Malformed body was not safely rejected');
    let throttled=0,missing=0;
    for(let i=0;i<20;i++){
      const r=await fetch(base+(i%2?'/api/AUTH/__phase28_missing__':'/api/auth/__phase28_missing__'),{method:'POST',headers:{'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(3000),redirect:'error'});
      if(r.status===429)throttled++;else if(r.status===404)missing++;
      await r.arrayBuffer();
    }
    if(missing!==10||throttled!==10)throw Error('Actual auth quota differs from expected fixture');
    const metricResponse=await get('/api/ops/metrics',auth);
    const rawMetrics=await metricResponse.text(), metrics=JSON.parse(rawMetrics);
    if(metricResponse.status!==200||!metricResponse.headers.get('cache-control')?.includes('no-store')||metrics.scope!=='local-process'||metrics.groups.auth.completed!==20||metrics.groups.auth.throttled!==10||!metrics.alerts.some(a=>a.code==='THROTTLE_RATE'&&a.group==='auth')||rawMetrics.includes(sentinel)||rawMetrics.includes(token))throw Error('Aggregated operator metrics not confirmed');
    const probe=spawnSync(process.execPath,[fileURLToPath(new URL('./probe-local-ops.mjs',import.meta.url)),'--loopback-port',String(port)],{env:{...qualityEnvironment(process.env,true,guard),TKD365_OPS_TOKEN:token},encoding:'utf8',timeout:15000});
    if(probe.status!==2||!JSON.parse(probe.stdout).alerts.some(a=>a.code==='THROTTLE_RATE'))throw Error('Local alert probe not confirmed');
    // Admit a slow synthetic request before SIGTERM, then finish its body.
    // The API must complete the admitted request rather than terminate abruptly.
    const body='{"fixture":true}';
    let pendingReq;
    const pending=new Promise((resolve,reject)=>{
      pendingReq=request(base+'/api/__handoff_missing__',{method:'POST',headers:{'Content-Type':'application/json','Content-Length':Buffer.byteLength(body)}},r=>{r.resume();r.on('end',()=>resolve(r.statusCode));});
      pendingReq.on('error',reject);pendingReq.setTimeout(5000,()=>pendingReq.destroy(Error('Fixture timeout')));
      pendingReq.write(body.slice(0,1));
    });
    pending.catch(()=>{});
    try{
      let admitted=false;
      for(let i=0;i<20;i++){
        const r=await get('/api/ops/metrics',auth);
        if((await r.json()).inFlight>=1){admitted=true;break;}
        await delay(50);
      }
      if(!admitted)throw Error('Slow request not admitted');
      child.kill('SIGTERM');
      await delay(100);
      pendingReq.end(body.slice(1));
      if(await pending!==404)throw Error('Admitted request did not complete during drain');
      const result=await Promise.race([exit,delay(7000).then(()=>null)]);
      if(result?.code!==0||overflow||logs.includes(sentinel)||logs.includes(token))throw Error('Clean shutdown or request-log privacy not confirmed');
    }finally{pendingReq?.destroy();}
    console.log('PHASE28_OPERATIONS_PASSED');
    return {health:200,retiredRoute:404,unknownRoute:404,readiness:200,operatorAuthorization:true,authQuota:{missing,throttled},localAlertProbe:true,gracefulShutdown:true,logPrivacyFixture:true,scope:'loopback, synthetic configuration; no database readiness assertion'};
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
