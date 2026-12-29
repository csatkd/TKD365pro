import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  qualityPlan, qualityEnvironment, unmetDependencies, qualityVerdict, reportMarkdown,
  FIXTURE_ORIGIN, FIXTURE_KEY,
} from '../quality/plan.mjs';

test('quick plan is dependency-free and uses only explicit synthetic suites', () => {
  const plan=qualityPlan('quick');
  assert.equal(plan.length,1);
  assert.equal(plan[0].command[0],'node');
  assert.equal(plan[0].command.filter(x=>x.endsWith('.test.mjs')).length,46);
  assert.equal(plan[0].networkGuard,true);
});
test('full plan includes install, audit, complete typecheck, web/API build and browser', () => {
  const plan=qualityPlan('full');
  for (const id of ['rls-fixture','schema-fixture','install','business-schema-fixture','audit','session-access','document-load','phase27-competition','pwa-continuity','club-isolation','score-archive','all-types','web-types','api-types','routes','onboarding','web-build','api-build','artifact-integrity','handoff-rehearsal','static-rehearsal','browser','pilot-fixture','training-fixture','demo-fixture','institutional-fixture','staging-layout-fixture','candidate-fixture']) assert.ok(plan.some(s=>s.id===id));
  assert.ok(plan.find(s=>s.id==='install').command.includes('--frozen-lockfile'));
  assert.ok(plan.find(s=>s.id==='audit').command.includes('high'));
  assert.deepEqual(plan.find(s=>s.id==='handoff-rehearsal').dependencies,['artifact-integrity']);
  assert.equal(plan.find(s=>s.id==='handoff-rehearsal').networkGuard,true);
  assert.equal(plan.at(-1).id,'candidate-fixture');
  const schema=plan.find(s=>s.id==='schema-fixture');
  assert.deepEqual(schema.dependencies,['rls-fixture']);assert.equal(schema.fixture,true);assert.equal(schema.networkGuard,true);
  const business=plan.find(s=>s.id==='business-schema-fixture');assert.deepEqual(business.dependencies,['schema-fixture','install']);assert.equal(business.networkGuard,true);
  const staging=plan.findIndex(s=>s.id==='staging-layout-fixture');
  assert.deepEqual(plan[staging].dependencies,plan.slice(0,staging).map(s=>s.id));
  const institutional=plan.findIndex(s=>s.id==='institutional-fixture');
  assert.deepEqual(plan[institutional].dependencies,plan.slice(0,institutional).map(s=>s.id));
  const demo=plan.findIndex(s=>s.id==='demo-fixture');
  assert.deepEqual(plan[demo].dependencies,plan.slice(0,demo).map(s=>s.id));
  const training=plan.findIndex(s=>s.id==='training-fixture');
  assert.deepEqual(plan[training].dependencies,plan.slice(0,training).map(s=>s.id));
  assert.deepEqual(plan.at(-1).dependencies,plan.slice(0,-1).map(s=>s.id));
  const pilot=plan.findIndex(s=>s.id==='pilot-fixture');
  assert.deepEqual(plan[pilot].dependencies,plan.slice(0,pilot).map(s=>s.id));
  assert.equal(plan.at(-1).networkGuard,true);
  for (const id of ['session-access','document-load','phase27-competition','pwa-continuity','club-isolation','score-archive']) {
    const check=plan.find(s=>s.id===id);
    assert.deepEqual(check.dependencies,['install']);
    assert.equal(check.fixture,true);
    assert.equal(check.networkGuard,true);
  }
  for (const item of plan) assert.doesNotMatch(item.command.join(' '),/check:supabase|apply-supabase|deploy|migration|\.sql|psql|supabase db/i);
});
test('each dependency precedes its consumer and blocked steps cannot run', () => {
  const plan=qualityPlan('full');
  for (const [i,item] of plan.entries()) for (const id of item.dependencies) assert.ok(plan.slice(0,i).some(s=>s.id===id));
  assert.deepEqual(unmetDependencies(plan.find(s=>s.id==='browser'),[{id:'web-build',status:'failed'},{id:'chromium',status:'passed'}]),['web-build']);
});
test('all failure and skip states prevent success; quick success is not full approval', () => {
  for (const mode of ['quick','full']) {
    const plan=qualityPlan(mode);
    const complete=plan.map(x=>({id:x.id,status:'passed'}));
    assert.equal(qualityVerdict(mode,plan,complete),mode==='quick'?'targeted-passed':'automated-passed');
    for (const status of ['failed','skipped']) assert.equal(qualityVerdict(mode,plan,[{...complete[0],status},...complete.slice(1)]),'failed');
    assert.equal(qualityVerdict(mode,plan,complete.slice(1)),'failed');
  }
  assert.throws(()=>qualityPlan('deploy'),/Invalid mode/);
});
test('no caller credential survives in either fixture or ordinary subprocess environment', () => {
  const caller={PATH:'/usr/bin',HOME:'/tmp',SUPABASE_URL:'https://real.example',SUPABASE_SERVICE_ROLE_KEY:'SECRET',
    VITE_SUPABASE_ANON_KEY:'REAL',DATABASE_URL:'secret',GITHUB_TOKEN:'secret',RESEND_API_KEY:'secret',
    NODE_OPTIONS:'--require malicious.js',NPM_TOKEN:'private',TZ:'America/New_York'};
  for(const fixture of [false,true]){
    const env=qualityEnvironment(caller,fixture,fixture?'/tmp/guard.mjs':null);
    for(const key of ['SUPABASE_SERVICE_ROLE_KEY','DATABASE_URL','GITHUB_TOKEN','RESEND_API_KEY','NPM_TOKEN']) assert.equal(env[key],undefined);
    assert.equal(env.PATH,caller.PATH);
    assert.equal(env.SUPABASE_URL,fixture?FIXTURE_ORIGIN:undefined);
    assert.equal(env.VITE_SUPABASE_ANON_KEY,fixture?FIXTURE_KEY:undefined);
    assert.equal(env.NODE_OPTIONS,fixture?'--import=/tmp/guard.mjs':undefined);
  }
});
test('reports make incomplete, failed and skipped checks explicit without release approval', () => {
  const report={mode:'full',revision:'abc',verdict:'failed',results:[
    {label:'Typecheck',status:'failed',durationMs:1000,detail:'Code 2'},
    {label:'Navigateur',status:'skipped',durationMs:0,detail:'Build failed | incomplete'},
  ]};
  const md=reportMarkdown(report);
  assert.match(md,/ÉCHEC/); assert.match(md,/NON EXÉCUTÉ/); assert.match(md,/aucune autorisation de publication/);
  assert.match(md,/Build failed \\\| incomplete/);
});
test('network guard blocks external Node fetch and sockets, allows loopback and refuses redirects', () => {
  const guard=fileURLToPath(new URL('../quality/guard-local-network.mjs',import.meta.url));
  const code=`
    import assert from 'node:assert/strict';
    import {createServer} from 'node:http';
    import net from 'node:net';
    await assert.rejects(fetch('https://example.invalid'),/blocked/);
    assert.throws(()=>net.connect(443,'example.invalid'),/blocked/);
    const server=createServer((req,res)=>{
      if(req.url==='/redirect'){res.writeHead(302,{location:'https://example.invalid'});res.end();}
      else res.end('fixture');
    });
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    try {
      const base='http://127.0.0.1:'+server.address().port;
      assert.equal(await (await fetch(base)).text(),'fixture');
      await assert.rejects(fetch(base+'/redirect'));
    } finally { await new Promise(resolve=>server.close(resolve)); }
  `;
  const result=spawnSync(process.execPath,['--import',guard,'--input-type=module','-e',code],{encoding:'utf8',timeout:10000,env:{PATH:process.env.PATH}});
  assert.equal(result.status,0,result.stderr);
});
