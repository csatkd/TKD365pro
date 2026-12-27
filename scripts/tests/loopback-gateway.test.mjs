import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdir,mkdtemp,writeFile,rm } from 'node:fs/promises';
import { createServer,request as rawRequest } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { auditArtifacts,FIXTURE_ORIGIN,FIXTURE_KEY } from '../release/artifact-audit.mjs';
import { prepareHandoff } from '../release/release-handoff.mjs';
import { startFixtureGateway,routeFixtureRequest,fixtureUpstreamHeaders } from '../release/loopback-gateway.mjs';

const revision='a'.repeat(40);
const env={NODE_ENV:'production',PORT:'5199',BASE_PATH:'/',VITE_SUPABASE_URL:FIXTURE_ORIGIN,SUPABASE_URL:FIXTURE_ORIGIN,VITE_SUPABASE_ANON_KEY:FIXTURE_KEY,SUPABASE_ANON_KEY:FIXTURE_KEY};
const files=new Map(['index.html','manifest.json','sw.js','assets/main.js','robots.txt','logo.png'].map(s=>[s,{}]));
const route=(p,m='GET')=>routeFixtureRequest(p,m,files);
const rootHtml='<html><script src="/assets/main.js"></script><div id="root"></div></html>';
async function fixture(t){
  const root=await mkdtemp(join(tmpdir(),'tkd365-gateway-test-'));t.after(()=>rm(root,{recursive:true,force:true}));
  const webDir=join(root,'web-src'),apiDir=join(root,'api-src'),outputParent=join(root,'out');
  await mkdir(join(webDir,'assets'),{recursive:true});await mkdir(apiDir);await mkdir(outputParent);
  await writeFile(join(webDir,'index.html'),rootHtml);
  await writeFile(join(webDir,'manifest.json'),'{}');await writeFile(join(webDir,'sw.js'),'// fixture');
  await writeFile(join(webDir,'assets/main.js'),JSON.stringify([FIXTURE_ORIGIN,FIXTURE_KEY]));await writeFile(join(apiDir,'index.mjs'),'export {};');
  const trustedManifest=await auditArtifacts({webDir,apiDir,mode:'fixture',env,revision});
  assert.equal(trustedManifest.status,'passed');
  const {directory}=await prepareHandoff({webDir,apiDir,outputParent,trustedManifest,mode:'fixture',env,revision});
  return {directory,trustedManifest,revision};
}
async function mockApi(t){
  let calls=0;
  const server=createServer(async(req,res)=>{
    calls++;
    const chunks=[];for await(const chunk of req)chunks.push(chunk);
    if(req.url==='/api/missing'){res.writeHead(404,{'content-type':'application/json'}).end('{"missing":true}');return;}
    res.writeHead(200,{'content-type':'application/json','cache-control':'public, max-age=100','connection':'x-hop','x-hop':'not forwarded','set-cookie':['fixture-a=1; HttpOnly','fixture-b=2; HttpOnly']});
    res.end(JSON.stringify({target:req.url,method:req.method,body:Buffer.concat(chunks).toString(),headers:req.headers}));
  });
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  const port=server.address().port;
  let stopped=false;
  const stop=async()=>{if(stopped)return;stopped=true;server.closeAllConnections();await new Promise(resolve=>server.close(resolve));};
  t.after(stop);
  return {port,stop,calls:()=>calls};
}
async function setup(t){
  const f=await fixture(t),api=await mockApi(t),gateway=await startFixtureGateway({...f,apiPort:api.port});t.after(()=>gateway.close());
  return {...f,api,gateway,get:(p,init={})=>fetch(gateway.origin+p,{redirect:'error',...init})};
}
test('same-origin web and API routes are distinct and API retains query and prefix',()=>{
  assert.deepEqual(route('/'),{file:'index.html'});
  assert.deepEqual(route('/competition-command-center?tab=today'),{file:'index.html'});
  assert.deepEqual(route('/robots.txt'),{file:'robots.txt'});
  assert.deepEqual(route('/assets/main.js'),{file:'assets/main.js'});
  assert.deepEqual(route('/api/healthz?x=%2f%25'),{api:true,target:'/api/healthz?x=%2f%25'});
  assert.deepEqual(route('/api','POST'),{api:true,target:'/api'});
  assert.deepEqual(route('/API/healthz'),{api:true,target:'/API/healthz'});
});
test('ambiguous request targets are rejected before URL normalization',()=>{
  for(const p of ['https://example.invalid/api','//evil.invalid','/../api','/x/./api','/%2e%2e/api','/x%2fapi','/x%5capi','/x%252fapi','/x%00','/x%3fapi','/x#hash','/x\\api','/bad%zz','/x//api'])assert.ok([400,404].includes(route(p).status),p);
});
test('private paths, direct Supabase endpoints and unknown assets do not fall back to SPA',()=>{
  for(const p of ['/.env','/a/.git/config','/release-artifacts.json','/assets','/assets/missing','/rest/v1/competitions','/AUTH/v1/user','/storage/v1/object','/functions/v1/x','/graphql/v1','/missing.js'])assert.equal(route(p).status,404,p);
  assert.equal(route('/competition-command-center','POST').status,405);
  assert.equal(route('/api/healthz','CONNECT').status,405);
});
test('upstream forwarding discards caller host and hop-by-hop headers',()=>{
  const headers=fixtureUpstreamHeaders({host:'evil.invalid',forwarded:'host=evil.invalid','x-forwarded-host':'evil.invalid','x-forwarded-proto':'https','x-forwarded-for':'203.0.113.1','x-real-ip':'203.0.113.2',connection:'keep-alive, x-junk','x-junk':'nominated','transfer-encoding':'chunked','content-length':'999',authorization:'Bearer fixture',cookie:'fixture=1','content-type':'application/json'},'127.0.0.1:1111',2);
  assert.equal(headers.host,'127.0.0.1:1111');assert.equal(headers['x-forwarded-host'],headers.host);assert.equal(headers['x-forwarded-proto'],'http');assert.equal(headers['x-forwarded-for'],'127.0.0.1');
  assert.equal(headers.authorization,'Bearer fixture');assert.equal(headers.cookie,'fixture=1');assert.equal(headers['content-length'],'2');
  for(const key of ['forwarded','x-real-ip','connection','x-junk','transfer-encoding'])assert.equal(headers[key],undefined);
});
test('verified web entry, deep route and exact asset use cache revalidation; HEAD empty',async t=>{
  const {get,api}=await setup(t);
  for(const p of ['/','/competition-command-center','/manifest.json','/sw.js','/assets/main.js']){
    const r=await get(p);assert.equal(r.status,200);assert.match(r.headers.get('cache-control'),/must-revalidate/);
    const body=await r.text();if(p==='/'||p==='/competition-command-center')assert.equal(body,rootHtml);
  }
  const head=await get('/assets/main.js',{method:'HEAD'});assert.equal(head.status,200);assert.equal(await head.text(),'');assert.ok(Number(head.headers.get('content-length'))>0);
  assert.equal(api.calls(),0);
});
test('API forwards body, method and query, overrides forwarded headers, preserves cookies',async t=>{
  const {get,gateway}=await setup(t);
  const r=await get('/api/echo?q=a%2Fb',{method:'POST',body:'{"ok":true}',headers:{'content-type':'application/json','x-forwarded-host':'evil.invalid','x-forwarded-proto':'https','x-real-ip':'203.0.113.2','forwarded':'host=evil.invalid',authorization:'Bearer fixture'}});
  assert.equal(r.status,200);assert.equal(r.headers.get('cache-control'),'no-store');assert.equal(r.headers.get('x-hop'),null);assert.equal(r.headers.getSetCookie().length,2);
  const json=await r.json();assert.equal(json.target,'/api/echo?q=a%2Fb');assert.equal(json.method,'POST');assert.equal(json.body,'{"ok":true}');assert.equal(json.headers['x-forwarded-host'],new URL(gateway.origin).host);assert.equal(json.headers['x-forwarded-proto'],'http');assert.equal(json.headers['x-real-ip'],undefined);assert.equal(json.headers.forwarded,undefined);assert.equal(json.headers.authorization,'Bearer fixture');
});
test('API 404 stays a real API 404 and never HTML',async t=>{
  const {get}=await setup(t);const r=await get('/api/missing');assert.equal(r.status,404);assert.match(r.headers.get('content-type'),/application\/json/);assert.deepEqual(await r.json(),{missing:true});
});
test('API outage returns 502 while SPA remains reachable',async t=>{
  const {get,api}=await setup(t);await api.stop();
  const r=await get('/api/healthz');assert.equal(r.status,502);assert.match(await r.text(),/indisponible/);
  const web=await get('/competition-command-center');assert.equal(web.status,200);assert.equal(await web.text(),rootHtml);
});
test('private/unknown paths and static mutation are refused without upstream access',async t=>{
  const {get,api}=await setup(t);
  for(const p of ['/.env','/release-artifacts.json','/rest/v1/competitions','/assets/missing.js'])assert.equal((await get(p)).status,404,p);
  assert.equal((await get('/competition-command-center',{method:'POST',body:'fixture'})).status,405);
  assert.equal(api.calls(),0);
});
test('API body over fixture limit returns 413 without forwarding',async t=>{
  const {get,api}=await setup(t);
  const r=await get('/api/echo',{method:'POST',body:'x'.repeat(1024*1024+1)});
  assert.equal(r.status,413);assert.equal(api.calls(),0);
});
test('changed audited asset is refused even after initial gateway startup',async t=>{
  const {get,directory}=await setup(t);
  await writeFile(join(directory,'web','assets','main.js'),'tampered');
  assert.equal((await get('/assets/main.js')).status,503);
});
test('candidate mode, wrong revision, invalid port and changed package refuse bind',async t=>{
  const f=await fixture(t),api=await mockApi(t);
  await assert.rejects(startFixtureGateway({...f,apiPort:0}));
  await assert.rejects(startFixtureGateway({...f,apiPort:api.port,revision:'b'.repeat(40)}));
  await assert.rejects(startFixtureGateway({...f,apiPort:api.port,trustedManifest:{...f.trustedManifest,mode:'candidate'}}));
  await writeFile(join(f.directory,'web','index.html'),'tampered');
  await assert.rejects(startFixtureGateway({...f,apiPort:api.port}));
});
test('non-normalized path handled by real HTTP parser is still rejected',async t=>{
  const {gateway,api}=await setup(t);
  const url=new URL(gateway.origin);
  const status=await new Promise((resolve,reject)=>{
    const req=rawRequest({hostname:url.hostname,port:url.port,path:'/assets/%2e%2e/api/healthz',method:'GET'},res=>{res.resume();resolve(res.statusCode);});
    req.on('error',reject);req.end();
  });
  assert.equal(status,400);assert.equal(api.calls(),0);
});

test('hosting templates preserve API prefix, private loopback and missing assets; not production configuration tests',async()=>{
  const {readFile}=await import('node:fs/promises');
  const config=await readFile(new URL('../../deploy/vps/tkd365.nginx.conf.example',import.meta.url),'utf8');
  const unit=await readFile(new URL('../../deploy/vps/tkd365.service.example',import.meta.url),'utf8');
  const apache=await readFile(new URL('../../deploy/cpanel/.htaccess.example',import.meta.url),'utf8');
  assert.match(config,/proxy_pass http:\/\/127\.0\.0\.1:5199;/);
  assert.match(config,/proxy_intercept_errors off;/);
  assert.match(config,/proxy_next_upstream off;/);
  assert.match(config,/root \/srv\/tkd365\/current\/web;/);
  assert.match(config,/location \/assets\/ \{ try_files \$uri =404;/);
  assert.match(config,/proxy_set_header X-Forwarded-Proto https;/);
  assert.match(unit,/User=tkd365/);assert.match(unit,/NoNewPrivileges=true/);assert.match(unit,/TKD365_BIND_HOST=127\.0\.0\.1/);
  assert.ok(apache.indexOf('RewriteRule (^|/)\\.')<apache.indexOf('RewriteRule ^assets'));
  assert.match(apache,/RewriteRule \^api\(\?:\/\|\$\) - \[L,NC\]/);
  assert.match(apache,/R=404,L,NC/);
});
