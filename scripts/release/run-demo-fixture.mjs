// CI demonstration captures, using the real audited UI and isolated synthetic
// context. No API process, live Supabase, actual login or write is allowed.
import assert from 'node:assert/strict';
import { mkdtemp,readFile,writeFile,stat } from 'node:fs/promises';
import { dirname,resolve,join,basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { qualityPlan,FIXTURE_ORIGIN,FIXTURE_KEY } from '../quality/plan.mjs';
import { demoScenes } from '../demo/demo-sandbox.mjs';
import { stageLocalDemo } from '../demo/demo-release.mjs';
import { openDemoBrowser,openDemoScene } from '../demo/demo-browser.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..'),out=join(root,'quality-results/full');
const read=name=>readFile(join(out,name),'utf8').then(JSON.parse);
let staged,browser,stage='prerequisites';
try{
  if(process.env.SUPABASE_URL!==FIXTURE_ORIGIN||process.env.SUPABASE_ANON_KEY!==FIXTURE_KEY||process.env.VITE_SUPABASE_URL!==FIXTURE_ORIGIN||process.env.VITE_SUPABASE_ANON_KEY!==FIXTURE_KEY)throw Error('Fixture required');
  const [quality,training]=await Promise.all(['report.json','phase30-training-rehearsal.json'].map(read));
  const revision=quality.revision,plan=qualityPlan('full'),prerequisites=plan.slice(0,plan.findIndex(s=>s.id==='demo-fixture'));
  if(!/^[a-f0-9]{40}$/.test(revision)||quality.mode!=='full'||quality.results.length!==prerequisites.length||!prerequisites.every(p=>quality.results.filter(r=>r.id===p.id&&r.status==='passed').length===1)||training.revision!==revision||training.scope!=='synthetic-ci-only'||training.status!=='training-materials-verified'||training.publication!=='blocked')throw Error('Prior fixture not confirmed');
  stage='verified-handoff';
  staged=await stageLocalDemo(root,revision,{requireFullQuality:false});
  // HEAD/host/API/static denial at the server independently of browser routing.
  const local=await fetch(staged.origin+'/',{signal:AbortSignal.timeout(5000),redirect:'error'});
  assert.equal(local.status,200);assert.equal(local.headers.get('x-tkd365-demo'),'synthetic-read-only');assert.match(await local.text(),/id=["']root["']/);
  for(const path of ['/API/healthz','/.env','/assets/__phase31_missing__.js','/storage/v1/object'])assert.equal((await fetch(staged.origin+path,{signal:AbortSignal.timeout(5000),redirect:'error'})).status,404);
  assert.equal((await fetch(staged.origin+'/api/pss/webhook',{method:'POST',body:'{}',signal:AbortSignal.timeout(5000),redirect:'error'})).status,405);
  stage='browser-launch';
  browser=await openDemoBrowser(true);
  const captures=await mkdtemp(join(out,'phase31-demo-')),results=[];
  const cases=[...demoScenes.map(s=>({scene:s,viewport:{width:1440,height:900},suffix:'desktop'})),{scene:demoScenes.find(s=>s.id==='supervision'),viewport:{width:390,height:844},suffix:'mobile'}];
  for(const {scene,viewport,suffix} of cases){
    stage=scene.id+'-'+suffix+'-open';
    const session=await openDemoScene(browser,staged.origin,scene,{viewport});
    try{
      stage=scene.id+'-'+suffix+'-checks';
      const {page,context,counters,errors}=session;
      if(scene.id==='connexion'){
        await page.waitForURL(/\/sign-up-login-screen(?:\?|$)/);
        await page.getByRole('form',{name:'Formulaire de connexion'}).waitFor();
      }else if(scene.id==='supervision'){
        await page.getByRole('heading',{name:'Assistant intelligent de compétition'}).waitFor();
        await page.getByRole('heading',{name:'Supervision technique et reprise'}).waitFor();
        const search=page.getByRole('textbox',{name:'Rechercher un athlète ou une catégorie'});
        await search.waitFor();await search.fill('Athlète fictif A');await page.getByText(/Athlète fictif A\s*\/\s*Athlète fictif B/i).first().waitFor();
        if(suffix==='mobile'){
          const previous=counters.mockReads;await context.setOffline(true);
          await page.getByText('Connexion interrompue : dernier relevé conservé.',{exact:false}).first().waitFor();
          await search.waitFor({state:'detached'});await context.setOffline(false);await search.waitFor();
          assert.ok(counters.mockReads>previous,'Reconnection must obtain a new mock read');
        }
      }else if(scene.id==='tatami'){
        await page.getByRole('heading',{name:'Recette',exact:true}).waitFor();
      }else if(scene.id.startsWith('pss-')){
        await page.getByRole('button',{name:'Configuration',exact:true}).waitFor();
        const manual=page.getByRole('button',{name:'Saisie manuelle',exact:true});
        if(scene.id==='pss-arbitre')await manual.waitFor();else assert.equal(await manual.count(),0);
      }
      assert.equal(errors.length,0,'Uncaught browser errors');
      const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2);
      assert.equal(overflow,false,'Unexpected horizontal overflow');
      stage=scene.id+'-'+suffix+'-capture';
      const capture=scene.id+'-'+suffix+'.png';
      await page.screenshot({path:join(captures,capture),animations:'disabled'});
      assert.ok((await stat(join(captures,capture))).size>1000,'Capture missing');
      // Deliberate synthetic blocked write; no actual mutation and no body data.
      const rejected=await page.evaluate(async()=>{const res=await fetch('/api/pss/webhook',{method:'POST',body:'{}'});return res.status;});
      assert.equal(rejected,403);assert.ok(counters.blockedWrites>=1);
      results.push({scene:scene.id,viewport:suffix,capture,blockedWrite:true,readOnly:true});
    }finally{await session.close();}
  }
  const report={revision,scope:'loopback-fixture-read-only',status:'local-demo-verified',capturesDirectory:basename(captures),results,serverReadOnly:true,offlineReconnection:true,externalServices:'not-connected',publication:'blocked',realDataPilot:'blocked'};
  await writeFile(join(out,'phase31-demo-rehearsal.json'),JSON.stringify(report,null,2)+'\n',{mode:0o600});
  console.log('PHASE31_LOCAL_DEMO_PASSED',JSON.stringify({scenes:results.length,desktop:6,mobile:1,publication:'blocked',captureDirectory:report.capturesDirectory}));
}catch(error){
  // All inputs are synthetic. No raw URLs, browser errors or fixture cookies.
  console.error('Phase 31 local demo not confirmed; no publication.',stage,error?.name==='AssertionError'?'Assertion failed':error?.name==='TimeoutError'?'Timeout':'Rehearsal unavailable');
  process.exitCode=1;
}finally{try{await browser?.close();}finally{await staged?.close();}}
