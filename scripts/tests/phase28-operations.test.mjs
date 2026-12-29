import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm, symlink, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { OperationalMetrics, trafficGroup, opsTokenAllowed, LocalReadiness, BoundedRateLimitStore, evaluateOperationalAlerts, safeApiError } from '../../artifacts/api-server/src/lib/operations.ts';
import { evaluateStagingConfig, checkStagingFile } from '../release/staging-preflight.mjs';

test('metric groups are fixed and unknown paths never become labels',()=>{
  for(const [url,group] of [['/api/auth/password-recovery?private=x','auth'],['/api/documents/access?athlete=fixture','documents'],['/api/pss/webhook','scores'],['/api/competition/score-conflict-archive','scores'],['/api/competition/workflow-transition','competition'],['/api/email/foo','email'],['/api/healthz','system'],['/api/readyz','system'],['/api/ops/metrics','system'],['/api/unknown/private-id','other']])assert.equal(trafficGroup(url),group);
});
test('rolling five buckets, completion versus abort, idempotence and no high-cardinality labels',()=>{
  let now=60000;
  const metrics=new OperationalMetrics(()=>now);
  const one=metrics.begin('documents'),two=metrics.begin('scores');
  assert.equal(metrics.snapshot().inFlight,2);
  now+=200;one(429);one(500);two(200,true);
  let s=metrics.snapshot();assert.equal(s.inFlight,0);
  assert.equal(s.groups.documents.completed,1);assert.equal(s.groups.documents.clientErrors,1);assert.equal(s.groups.documents.throttled,1);
  assert.equal(s.groups.documents.serverErrors,0);assert.equal(s.groups.documents.latency[2],1);
  assert.equal(s.groups.scores.aborted,1);assert.equal(s.groups.scores.completed,0);
  for(let i=0;i<1000;i++)metrics.begin('private-'+i)(404);
  assert.equal(Object.keys(metrics.snapshot().groups).length,7);assert.equal(metrics.snapshot().groups.other.completed,1000);
  now=5*60000;assert.equal(metrics.snapshot().groups.documents.completed,1);
  now=6*60000;assert.equal(metrics.snapshot().groups.documents.completed,0);
});
test('alert ratios require minimum samples; legitimate conflicts alone never alert',()=>{
  let now=60000;const m=new OperationalMetrics(()=>now);
  for(let i=0;i<19;i++)m.begin('scores')(409);
  assert.deepEqual(evaluateOperationalAlerts(m.snapshot(),true),[]);
  m.begin('scores')(409);assert.deepEqual(evaluateOperationalAlerts(m.snapshot(),true),[]);
  for(let i=0;i<20;i++){
    const finish=m.begin('documents');now+=3000;finish(i===0?500:i<3?429:200);
  }
  for(let i=0;i<18;i++)m.begin('auth')(200);
  for(let i=0;i<2;i++)m.begin('auth')(200,true);
  const alerts=evaluateOperationalAlerts(m.snapshot(),false);
  for(const code of ['PROCESS_DRAINING','SERVER_ERROR_RATE','THROTTLE_RATE','ABORT_RATE','SLOW_RESPONSES'])assert.ok(alerts.some(a=>a.code===code),code);
});
test('operator token is opt-in, restricted to direct loopback and exact header format',()=>{
  const token='a'.repeat(43),header='Bearer '+token;
  assert.equal(opsTokenAllowed(token,header,'127.0.0.1'),true);
  assert.equal(opsTokenAllowed(token,header,'::ffff:127.0.0.1'),true);
  for(const [config,h,ip] of [[undefined,header,'127.0.0.1'],['short','Bearer short','127.0.0.1'],[token,header,'10.0.0.1'],[token,header,'127.0.0.2'],[token,'Bearer '+'b'.repeat(43),'127.0.0.1'],[token,'Bearer '+token+' trailing','127.0.0.1'],[token,undefined,'127.0.0.1']])assert.equal(opsTokenAllowed(config,h,ip),false);
});
test('readiness is local and one-way during shutdown; diagnostic contains fixed fields only',()=>{
  const state=new LocalReadiness();assert.equal(state.accepting,true);assert.equal(state.beginDrain(),true);assert.equal(state.accepting,false);assert.equal(state.beginDrain(),false);
  assert.deepEqual(safeApiError(400,'BAD_REQUEST','fixture-id'),{status:400,code:'BAD_REQUEST',requestId:'fixture-id'});
});
test('rate limiter bounds cardinality, retains current quotas and recovers after expiry',()=>{
  const store=new BoundedRateLimitStore(2);
  assert.equal(store.consume('a',0,10000,2).remaining,1);
  assert.equal(store.consume('a',1,10000,2).allowed,true);
  assert.equal(store.consume('a',2,10000,2).allowed,false);
  assert.equal(store.consume('b',2,10000,2).allowed,true);
  for(let i=0;i<100;i++)assert.equal(store.consume('c'+i,3,10000,2).capacity,true);
  assert.equal(store.size,2);assert.equal(store.consume('b',4,10000,2).allowed,true);
  assert.equal(store.consume('new',10003,10000,2).allowed,true);assert.equal(store.size,1);
});
const prod={productionSite:'https://main.example.invalid',productionProject:'https://productionref.supabase.co',target:'vps'};
const staging=()=>({TKD365_ENVIRONMENT:'staging',NODE_ENV:'production',BASE_PATH:'/',SITE_URL:'https://staging.example.invalid',VITE_SITE_URL:'https://staging.example.invalid',CORS_ORIGINS:'https://staging.example.invalid',SUPABASE_URL:'https://stagingref.supabase.co',VITE_SUPABASE_URL:'https://stagingref.supabase.co',TKD365_EXPECTED_SUPABASE_ORIGIN:'https://stagingref.supabase.co',SUPABASE_ANON_KEY:'sb_publishable_'+'x'.repeat(30),VITE_SUPABASE_ANON_KEY:'sb_publishable_'+'x'.repeat(30),SUPABASE_SERVICE_ROLE_KEY:'sb_secret_'+'y'.repeat(30),TKD365_BIND_HOST:'127.0.0.1',PORT:'5199',TKD365_CLAMD_SOCKET:'/run/clamav/clamd.ctl',TKD365_OPS_TOKEN:'t'.repeat(43),TKD365_SHUTDOWN_GRACE_MS:'150000'});
test('offline preflight accepts two explicit isolated targets without returning values',()=>{
  const env=staging(),result=evaluateStagingConfig(env,prod);
  assert.equal(result.status,'configuration-check-passed');assert.equal(result.publication,'blocked');assert.equal(result.checks.length,15);
  assert.doesNotMatch(JSON.stringify(result),/sb_secret_|supabase\.co|staging\.example|tttttttt|clamd\.ctl/);
  delete env.PORT;delete env.TKD365_BIND_HOST;
  assert.equal(evaluateStagingConfig(env,{...prod,target:'cpanel'}).status,'configuration-check-passed');
});
test('preflight blocks environment mixups, privileged build values, non-local scanner and unsafe credentials',()=>{
  const failures=[
    ['separate-staging-project',{SUPABASE_URL:prod.productionProject}],
    ['separate-staging-site',{SITE_URL:prod.productionSite}],
    ['same-build-project',{VITE_SUPABASE_URL:prod.productionProject}],
    ['same-build-project',{BASE_PATH:'/other/'}],
    ['public-key',{VITE_SUPABASE_ANON_KEY:'sb_secret_'+'y'.repeat(30)}],
    ['no-client-secret',{VITE_SECRET:'private'}],['no-client-secret',{VITE_GA_MEASUREMENT_ID:'G-TEST'}],
    ['private-api-bind',{TKD365_BIND_HOST:'0.0.0.0'}],
    ['local-scanner-endpoint',{TKD365_CLAMD_SOCKET:'/run/../unsafe'}],
    ['local-scanner-endpoint',{TKD365_CLAMD_LOCAL_PORT:'3310'}],
    ['mail-delivery-disabled',{RESEND_API_KEY:'private'}],
    ['no-unverified-db-connection',{SUPABASE_DB_URL:'postgres://private'}],
    ['operator-token-optional',{TKD365_OPS_TOKEN:'short'}],
  ];
  for(const [id,changes] of failures){
    const result=evaluateStagingConfig({...staging(),...changes},prod);
    assert.equal(result.status,'blocked',id);assert.equal(result.checks.find(c=>c.id===id)?.passed,false,id);
    assert.doesNotMatch(JSON.stringify(result),/postgres:\/\/|sb_secret_/);
  }
  const legacy=(ref,role)=>'eyJhbGciOiJIUzI1NiJ9.'+Buffer.from(JSON.stringify({ref,role})).toString('base64url')+'.fixture-signature';
  let env=staging();env.SUPABASE_ANON_KEY=env.VITE_SUPABASE_ANON_KEY=legacy('stagingref','anon');env.SUPABASE_SERVICE_ROLE_KEY=legacy('stagingref','service_role');
  assert.equal(evaluateStagingConfig(env,prod).status,'configuration-check-passed');
  env.SUPABASE_SERVICE_ROLE_KEY=legacy('productionref','service_role');
  assert.equal(evaluateStagingConfig(env,prod).checks.find(c=>c.id==='private-server-key').passed,false);
});
test('env reader never executes shell or follows symlinks; example cannot pass',async t=>{
  const dir=await mkdtemp(path.join(tmpdir(),'tkd365-config-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const file=path.join(dir,'staging.env');
  await writeFile(file,Object.entries(staging()).map(([k,v])=>k+'='+v).join('\n')+'\nUNRELATED=$(touch SHOULD_NOT_EXECUTE)\n',{mode:0o600});
  assert.equal((await checkStagingFile(file,prod)).status,'configuration-check-passed');
  await symlink(file,path.join(dir,'alias'));await assert.rejects(checkStagingFile(path.join(dir,'alias'),prod));
  const example=new URL('../../deploy/staging/staging.env.example',import.meta.url);
  assert.equal((await checkStagingFile(example,prod)).status,'blocked');
});
test('hosting templates exclude public metrics, keep API prefix and protect mutable web entrypoints',async()=>{
  const nginx=await readFile(new URL('../../deploy/vps/nginx-staging.conf.example',import.meta.url),'utf8');
  const apache=await readFile(new URL('../../deploy/cpanel/.htaccess.example',import.meta.url),'utf8');
  const unit=await readFile(new URL('../../deploy/vps/tkd365-staging.service.example',import.meta.url),'utf8');
  assert.match(nginx,/location ~\* \^\/api\/\+ops/);assert.match(nginx,/proxy_pass http:\/\/127\.0\.0\.1:5199;/);
  assert.match(nginx,/proxy_cache off/);assert.match(nginx,/proxy_buffering off/);assert.match(nginx,/location = \/sw.js/);
  assert.match(apache,/RewriteRule \^api\/\+ops/);assert.match(unit,/User=tkd365-staging/);assert.match(unit,/TimeoutStopSec=190/);
});
