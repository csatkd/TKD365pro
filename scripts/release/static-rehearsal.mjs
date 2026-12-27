// Synthetic loopback-only rehearsal, not a production traffic generator.
import { createServer } from 'node:http';
import { readFile, lstat } from 'node:fs/promises';
import path from 'node:path';
import { performance } from 'node:perf_hooks';

export function staticRoute(pathname) {
  if(typeof pathname!=='string'||!pathname.startsWith('/')||pathname.includes('\\')||/[\x00-\x1f]/.test(pathname))return {status:400};
  const parts=pathname.split('/').slice(1);
  if(parts.some(part=>part==='.'||part==='..'||part.startsWith('.')))return {status:404};
  if(/^\/(?:api|rest\/v1|auth\/v1|storage\/v1|functions\/v1|graphql\/v1)(?:\/|$)/.test(pathname))return {status:404};
  if(pathname==='/')return {file:'index.html',navigation:true};
  if(pathname.startsWith('/assets/')||path.posix.extname(pathname))return {file:pathname.slice(1),navigation:false};
  return {file:'index.html',navigation:true};
}
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.json':'application/json','.css':'text/css; charset=utf-8'};
export async function exerciseStaticBuild(root,{requests=200,concurrency=20}={}) {
  if(!Number.isInteger(requests)||requests<1||requests>1000||!Number.isInteger(concurrency)||concurrency<1||concurrency>40)throw new Error('Invalid synthetic bounds');
  const dir=path.resolve(root);
  const server=createServer(async(req,res)=>{
    try{
      if(!['GET','HEAD'].includes(req.method)){res.writeHead(405).end();return;}
      const pathname=decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname);
      const route=staticRoute(pathname);
      if(route.status){res.writeHead(route.status).end();return;}
      const file=path.resolve(dir,route.file);
      if(!file.startsWith(dir+path.sep)){res.writeHead(404).end();return;}
      const info=await lstat(file).catch(()=>null);
      if(!info?.isFile()||info.isSymbolicLink()){res.writeHead(404).end();return;}
      const bytes=await readFile(file);
      res.writeHead(200,{'content-type':mime[path.extname(file)]??'application/octet-stream','cache-control':'no-store'});
      res.end(req.method==='HEAD'?undefined:bytes);
    }catch{res.writeHead(400).end();}
  });
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  try{
    const origin='http://127.0.0.1:'+server.address().port;
    const paths=['/','/competition-command-center','/manifest.json','/sw.js'];
    let next=0,errors=0;const durations=[];
    const t0=performance.now();
    await Promise.all(Array.from({length:Math.min(concurrency,requests)},async()=>{
      while(next<requests){const route=paths[next++%paths.length];const start=performance.now();
        try{
          const response=await fetch(origin+route,{signal:AbortSignal.timeout(10000)});
          const body=await response.text();const ct=response.headers.get('content-type')??'';
          if(response.status!==200||(route==='/manifest.json'?!ct.includes('application/json'):route==='/sw.js'?!ct.includes('javascript'):!ct.includes('text/html')||!body.includes('id="root"')))errors++;
        }catch{errors++;}
        durations.push(performance.now()-start);
      }
    }));
    const elapsedMs=performance.now()-t0;
    const denied=await Promise.all(['/api/healthz','/assets/__absent__.js','/.env'].map(async p=>(await fetch(origin+p)).status));
    durations.sort((a,b)=>a-b);
    return {requests,concurrency,errors,deniedPathsCorrect:denied.every(s=>s===404),p95Ms:Math.round(durations[Math.ceil(durations.length*.95)-1]),elapsedMs:Math.round(elapsedMs),requestsPerSecond:Math.round(requests/(elapsedMs/1000)),scope:'loopback synthetic static responses only'};
  }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
}
