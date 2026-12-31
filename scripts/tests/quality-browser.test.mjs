// Real compiled UI, synthetic HTTP fixtures, no live Supabase or API access.
import assert from 'node:assert/strict';
import { test, before, after } from 'node:test';
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { FIXTURE_ORIGIN } from '../quality/plan.mjs';

const dist=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../artifacts/tkd365pro/dist/public');
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.woff2':'font/woff2','.woff':'font/woff','.ico':'image/x-icon'};
let server,browser,appUrl;
before(async()=>{
  const html=await readFile(path.join(dist,'index.html'),'utf8');
  assert.match(html,/id=["']root["']/,'Vite build required before browser checks');
  server=createServer(async(req,res)=>{
    try{
      const pathname=decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname);
      if(!['GET','HEAD'].includes(req.method)||pathname.startsWith('/api/')){res.writeHead(403);res.end();return;}
      const candidate=path.resolve(dist,'.'+pathname);
      if(candidate!==dist&&!candidate.startsWith(dist+path.sep)){res.writeHead(403);res.end();return;}
      let file=candidate;
      const info=await stat(file).catch(()=>null);
      if(!info?.isFile()){
        if(path.extname(pathname)){res.writeHead(404);res.end();return;}
        file=path.join(dist,'index.html');
      }
      const bytes=await readFile(file);
      res.writeHead(200,{'content-type':mime[path.extname(file)]??'application/octet-stream','cache-control':'no-store'});
      res.end(req.method==='HEAD'?undefined:bytes);
    }catch{res.writeHead(500);res.end();}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  appUrl='http://127.0.0.1:'+server.address().port;
  browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),headless:true,
    args:['--disable-background-networking','--disable-component-update','--no-first-run']});
},{timeout:120000});
after(async()=>{await browser?.close();if(server)await new Promise(resolve=>server.close(resolve));});

const user={id:'00000000-0000-4000-8000-000000000011',aud:'authenticated',role:'authenticated',email:'quality@example.invalid',
  email_confirmed_at:'2026-01-01T00:00:00Z',app_metadata:{},user_metadata:{},created_at:'2026-01-01T00:00:00Z'};
const compId='00000000-0000-4000-8000-000000000012';
const profile={id:user.id,email:user.email,full_name:'Personnel Recette',role:'federation',is_active:true,is_admin:true,is_super_admin:true,profile_completed_at:'2026-01-01T00:00:00Z'};
const fixtureSlot='00000000-0000-4000-8000-000000000013';

function fixtureRows(table,active,unknownCall=false,profileOverride={}){
  if(table==='user_profiles')return [{...profile,is_active:active,...profileOverride}];
  if(table==='competitions')return [{id:compId,name:'Compétition synthétique',date_start:new Date().toISOString(),status:'en cours'}];
  if(table==='tatami_sessions')return [{id:'session-fixture',competition_id:compId,tatami_number:1,tatami_name:'Recette',tatami_status:'idle',is_running:false,current_match_id:null,updated_at:new Date().toISOString(),red_score:0,blue_score:0,red_gam_jeom:0,blue_gam_jeom:0,time_remaining_secs:120,round_number:1,red_athlete:'',blue_athlete:'',red_club:'',blue_club:'',category_name:'',round_name:'',referee_name:''}];
  if(table==='tatami_match_slots')return [{id:fixtureSlot,competition_id:compId,tatami_number:1,category_name:'Seniors',match_id:'match-fixture',red_athlete:'Athlète fictif A',blue_athlete:'Athlète fictif B',round_name:'Tour',scheduled_time:new Date(Date.now()+300000).toISOString(),duration_minutes:5,slot_status:'scheduled',called_at:unknownCall?'invalid-call-time':null}];
  if(table==='competition_categories')return [{id:'category-fixture',competition_id:compId,name:'Seniors',comp_type:'Combat'}];
  return [];
}
async function withFixture({viewport,session=false,active=true,unknownCall=false,profileOverride={},metadata={},publicVerification=null,financeFixture=null},run){
  const fixtureUser={...user,user_metadata:metadata};
  const context=await browser.newContext({viewport,serviceWorkers:'block'});
  const dataReads=[],writeAttempts=[],pageErrors=[];
  try{
    context.setDefaultTimeout(30000);
    await context.routeWebSocket(/.*/,()=>{}); // do not connect to any WebSocket server
    await context.route('**/*',async route=>{
      const req=route.request();
      const url=new URL(req.url());
      const method=req.method();
      if(url.origin===appUrl && !url.pathname.startsWith('/api/') && ['GET','HEAD'].includes(method))return route.continue();
      if(url.origin===appUrl && url.pathname==='/api/public/verify-document' && method==='POST' && publicVerification){
        const response=await publicVerification(req);
        return route.fulfill({status:response.status??200,contentType:'application/json',body:JSON.stringify(response.body)});
      }
      if(url.origin!==FIXTURE_ORIGIN){
        if(url.origin===appUrl && url.pathname.startsWith('/api/') && method==='GET')return route.fulfill({status:200,contentType:'application/json',body:'[]'});
        return route.abort();
      }
      const cors={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'GET,HEAD,OPTIONS,POST','access-control-expose-headers':'content-range,range-unit'};
      const json=(data,status=200,extra={})=>route.fulfill({status,headers:{...cors,...extra},contentType:'application/json',body:method==='HEAD'?'':JSON.stringify(data)});
      if(method==='OPTIONS')return route.fulfill({status:204,headers:cors});
      if(financeFixture){const response=await financeFixture(req,url,method);if(response)return json(response.body,response.status??200);}
      if(url.pathname==='/auth/v1/user'&&method==='GET')return session?json(fixtureUser):json({message:'No session'},401);
      if(url.pathname==='/rest/v1/rpc/get_my_organizer_access'&&method==='POST')return json({});
      if(!['GET','HEAD'].includes(method)){writeAttempts.push(method+' '+url.pathname);return json({message:'Read-only fixture'},403);}
      if(url.pathname.startsWith('/rest/v1/')){
        const table=url.pathname.slice('/rest/v1/'.length);
        const rows=fixtureRows(table,active,unknownCall,profileOverride);
        dataReads.push(table);
        const headers={'content-range':rows.length?'0-'+(rows.length-1)+'/'+rows.length:'*/0','range-unit':'items'};
        return json(req.headers().accept?.includes('pgrst.object')?(rows[0]??null):rows,200,headers);
      }
      return json({message:'Fixture not implemented'},404);
    });
    if(session){
      const payload=Buffer.from(JSON.stringify({aud:'authenticated',role:'authenticated',sub:user.id,exp:Math.floor(Date.now()/1000)+3600})).toString('base64url');
      const fakeToken='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.'+payload+'.Zml4dHVyZQ';
      const auth={access_token:fakeToken,refresh_token:'fixture-refresh-token',token_type:'bearer',expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600,user:fixtureUser};
      await context.addCookies([{name:'sb-'+new URL(FIXTURE_ORIGIN).hostname.split('.')[0]+'-auth-token',value:encodeURIComponent(JSON.stringify(auth)),url:appUrl}]);
    }
    const page=await context.newPage();
    page.on('pageerror',error=>pageErrors.push(error.message));
    await run(page,dataReads,writeAttempts);
    assert.deepEqual(writeAttempts,[],'fixture must remain read only');
    assert.deepEqual(pageErrors,[],'uncaught browser errors');
  }finally{await context.close();}
}
async function noHorizontalOverflow(page){
  const size=await page.evaluate(()=>({actual:document.documentElement.scrollWidth,viewport:window.innerWidth}));
  assert.ok(size.actual<=size.viewport+2,'Horizontal viewport overflow: '+JSON.stringify(size));
}
for(const viewport of [{width:390,height:844},{width:768,height:1024},{width:1440,height:900}]){
  test('login and protected route redirect at '+viewport.width+'×'+viewport.height,{timeout:90000},async()=>{
    await withFixture({viewport},async(page,reads)=>{
      await page.goto(appUrl+'/competition-command-center');
      await page.waitForURL(/\/sign-up-login-screen(?:\?|$)/);
      await page.getByRole('heading',{name:'Connexion',exact:true}).waitFor();
      await page.getByRole('form',{name:'Formulaire de connexion'}).waitFor();
      await page.getByLabel('Afficher le mot de passe').click();
      await page.getByLabel('Masquer le mot de passe').waitFor();
      await noHorizontalOverflow(page);
      assert.equal(reads.includes('tatami_match_slots'),false,'guest accessed competition data');
    });
  });
}
test('inactive staff cannot load protected competition data',{timeout:90000},async()=>{
  await withFixture({viewport:{width:1440,height:900},session:true,active:false},async(page,reads)=>{
    await page.goto(appUrl+'/competition-command-center');
    await page.getByRole('heading',{name:'Accès suspendu'}).waitFor();
    assert.equal(reads.includes('tatami_match_slots'),false);
  });
});
for(const viewport of [{width:390,height:844},{width:768,height:1024},{width:1440,height:900}]){
  test('staff command center and projected athlete at '+viewport.width+'×'+viewport.height,{timeout:90000},async()=>{
    await withFixture({viewport,session:true},async page=>{
      await page.goto(appUrl+'/competition-command-center');
      await page.getByRole('heading',{name:'Centre de Commandement'}).waitFor();
      await page.getByRole('heading',{name:'Assistant intelligent de compétition'}).waitFor();
      await page.getByRole('heading',{name:'Supervision technique et reprise'}).waitFor();
      await page.getByText('Non mesuré',{exact:true}).waitFor();
      const search=page.getByRole('textbox',{name:'Rechercher un athlète ou une catégorie'});
      await search.waitFor();
      await search.fill('Athlète fictif A');
      await page.getByText(/Athlète fictif A\s*\/\s*Athlète fictif B/i).first().waitFor();
      await page.getByLabel('Intervalle entre les créneaux').selectOption('5');
      const comparison=page.getByRole('region',{name:'Comparaison des scénarios'});
      await comparison.waitFor();
      await comparison.getByText('5 min · Sélectionné',{exact:true}).waitFor();
      await noHorizontalOverflow(page);
    });
  });
}
test('queued local score suspends assistant until cleared and reread',{timeout:90000},async()=>{
  await withFixture({viewport:{width:1440,height:900},session:true},async page=>{
    await page.goto(appUrl+'/competition-command-center');
    const search=page.getByRole('textbox',{name:'Rechercher un athlète ou une catégorie'});
    await search.waitFor();
    const key='tkd365-offline-score-v2:'+encodeURIComponent(user.id)+':queue';
    await page.evaluate(({key,owner,competition})=>localStorage.setItem(key,JSON.stringify([{id:'test-local',userId:owner,competitionId:competition,kind:'kyorugi',pairingId:'pairing-fixture',attempts:0,payload:{},createdAt:new Date().toISOString(),status:'pending'}])),{key,owner:user.id,competition:compId});
    await page.getByText(/1 action\(s\) locale\(s\) non résolue\(s\)/).first().waitFor();
    assert.equal(await search.count(),0);
    assert.equal(await page.getByRole('region',{name:'Comparaison des scénarios'}).count(),0);
    await page.evaluate(key=>localStorage.removeItem(key),key);
    // Polling may already have performed the new read; if not, use Actualiser.
    await page.waitForFunction(()=>document.body.innerText.includes('Files locales lisibles')||document.querySelector('[aria-label="Rechercher un athlète ou une catégorie"]'));
    if(!await search.count())await page.getByRole('button',{name:'Actualiser',exact:true}).first().click();
    await search.waitFor();
  });
});

test('malformed call source displays unverified queue, never a confirmed call',{timeout:90000},async()=>{
  await withFixture({viewport:{width:390,height:844},session:true,unknownCall:true},async page=>{
    await page.goto(appUrl+'/competition-command-center');
    const queue=page.locator('section').filter({has:page.getByRole('heading',{name:"File d'appel par tatami",exact:true})});
    await queue.getByText('File à vérifier',{exact:false}).waitFor();
    assert.equal(await queue.getByText(/Appelé\s*:\s*Non vérifiable/).count(),1);
    assert.equal(await queue.getByText(/Prochain\s*:\s*Non vérifiable/).count(),1);
    assert.equal(await queue.getByText(/Athlète fictif A/).count(),0);
    await noHorizontalOverflow(page);
  });
});

test('network interruption hides actionable projection; reconnection requires a new server read',{timeout:90000},async()=>{
  await withFixture({viewport:{width:390,height:844},session:true},async(page,reads)=>{
    await page.goto(appUrl+'/competition-command-center');
    const search=page.getByRole('textbox',{name:'Rechercher un athlète ou une catégorie'});
    await search.waitFor();
    const previous=reads.filter(t=>t==='tatami_match_slots').length;
    await page.context().setOffline(true);
    await page.getByText('Connexion interrompue : dernier relevé conservé.',{exact:false}).first().waitFor();
    await page.getByText('Rapprochement suspendu tant que les deux sources ne sont pas récentes et lisibles.',{exact:true}).waitFor();
    await search.waitFor({state:'detached'});
    await page.context().setOffline(false);
    await search.waitFor();
    assert.ok(reads.filter(t=>t==='tatami_match_slots').length>previous,'projection needs a new server read');
    await noHorizontalOverflow(page);
  });
});

test('a second document queues an action; the command center suspends projections and requires reread',{timeout:90000},async()=>{
  await withFixture({viewport:{width:1440,height:900},session:true},async(page,reads)=>{
    await page.goto(appUrl+'/competition-command-center');
    const search=page.getByRole('textbox',{name:'Rechercher un athlète ou une catégorie'});
    await search.waitFor();
    const secondary=await page.context().newPage();
    try {
      await secondary.goto(appUrl+'/__phase8-fixture-tab.txt');
      const key='tkd365-offline-score-v2:'+encodeURIComponent(user.id)+':queue';
      await secondary.evaluate(({key,owner,competition})=>localStorage.setItem(key,JSON.stringify([{id:'tab-local',userId:owner,competitionId:competition,kind:'kyorugi',pairingId:'pairing-fixture',attempts:0,payload:{},createdAt:new Date().toISOString(),status:'pending'}])),{key,owner:user.id,competition:compId});
      await search.waitFor({state:'detached'});
      const previous=reads.filter(t=>t==='tatami_match_slots').length;
      await secondary.evaluate(key=>localStorage.removeItem(key),key);
      await page.getByText(/Files locales lisibles|Aucune action locale ouverte détectée/).first().waitFor();
      if(!await search.count()) {
        const refresh=page.getByRole('button',{name:'Actualiser',exact:true}).first();
        if(await refresh.isEnabled())await refresh.click();
      }
      await search.waitFor();
      assert.ok(reads.filter(t=>t==='tatami_match_slots').length>previous);
    } finally {await secondary.close();}
  });
});


test('federation with spoofed score metadata cannot open direct tatami score entry',{timeout:90000},async()=>{
  await withFixture({viewport:{width:1440,height:900},session:true,profileOverride:{role:'federation',is_admin:false,is_super_admin:false},metadata:{role:'arbitre',is_admin:true,is_super_admin:true}},async page=>{
    await page.goto(appUrl+'/tatami-scoring');
    await page.waitForURL(/\/federation-admin-dashboard(?:\?|$)/);
    assert.equal(await page.getByRole('heading',{name:'Gestion des Aires de Combat'}).count(),0);
  });
});
test('active referee can open tatami score entry',{timeout:90000},async()=>{
  await withFixture({viewport:{width:1440,height:900},session:true,profileOverride:{role:'arbitre',is_admin:false,is_super_admin:false}},async(page,reads)=>{
    await page.goto(appUrl+'/tatami-scoring');
    await page.getByRole('heading',{name:'Gestion des Aires de Combat'}).waitFor();
    await page.getByRole('heading',{name:'Recette',exact:true}).waitFor();
    assert.ok(reads.includes('tatami_sessions'));
    await noHorizontalOverflow(page);
  });
});
for(const role of ['federation','ligue','arbitre']){
  test('PSS: '+role+' can supervise; only referee sees manual score control',{timeout:90000},async()=>{
    await withFixture({viewport:{width:1440,height:900},session:true,profileOverride:{role,is_admin:false,is_super_admin:false}},async(page,reads)=>{
      await page.goto(appUrl+'/pss-interface');
      await page.getByRole('heading',{name:'Interface PSS Daedo & KPNP'}).waitFor();
      await page.getByRole('button',{name:'Configuration',exact:true}).waitFor();
      const manual=page.getByRole('button',{name:'Saisie manuelle',exact:true});
      if(role==='arbitre')await manual.waitFor();
      else assert.equal(await manual.count(),0);
      await page.waitForFunction(()=>!document.body.innerText.includes('Chargement...'));
      await noHorizontalOverflow(page);
    });
  });
}

test('technical supervision reports corrupt PSS journal, preserves it and records operator notes without writes',{timeout:90000},async()=>{
  await withFixture({viewport:{width:390,height:844},session:true},async page=>{
    await page.goto(appUrl+'/competition-command-center');
    const panel=page.getByRole('region',{name:'Supervision technique et reprise'});
    await panel.getByText('Aucun envoi ouvert détecté',{exact:true}).waitFor();
    await panel.getByText('Récent (sessions et créneaux)',{exact:true}).waitFor();
    const key='tkd365-pss-manual-journal-v1:'+encodeURIComponent(user.id);
    await page.evaluate(key=>localStorage.setItem(key,'invalid-journal'),key);
    await panel.getByText('Journal PSS non vérifiable',{exact:true}).waitFor();
    assert.equal(await page.evaluate(key=>localStorage.getItem(key),key),'invalid-journal');
    await panel.getByRole('button',{name:'Noter la prise en charge'}).click();
    await panel.getByText(/Prise en charge déclarée par l’opérateur/).waitFor();
    await panel.getByText('Journal PSS non vérifiable',{exact:true}).waitFor();
    await noHorizontalOverflow(page);
  });
});

// The POST handler below is a deliberately synthetic transport fixture. No
// physical document or independent attestation is created by browser tests.
for(const pathname of ['/verify-license','/verify-documents','/verify-institutional']){
 test('G44 anonymous public document route '+pathname,{timeout:90000},async()=>{
  await withFixture({viewport:{width:390,height:844}},async(page,reads)=>{
   await page.goto(appUrl+pathname);
   await page.getByRole('heading',{name:'Vérifier un document sportif'}).waitFor();
   await page.getByText('Accès libre · gratuit · sans compte',{exact:true}).waitFor();
   await page.getByRole('button',{name:'Vérifier gratuitement'}).waitFor();
   assert.equal(new URL(page.url()).pathname,pathname);
   assert.equal(await page.getByRole('heading',{name:'Connexion',exact:true}).count(),0);
   assert.ok(!reads.includes('phase393a_season_licenses')&&!reads.includes('athletes'));
   await noHorizontalOverflow(page);
  });
 });
}
test('G44 public verification uses anonymous POST, rejects unexpected personal data, clears receipt offline',{timeout:90000},async()=>{
 const ref='00000000-0000-4000-8000-000000000044',fingerprint='a'.repeat(64);
 const valid={status:'verified',kind:'license',document_state:'issued',period:'within_dates',version:null,
  checked_at:'2026-12-30T00:00:00Z',receipt_id:'00000000-0000-4000-8000-000000000045',seal:'b'.repeat(64),current_entitlement_verified:false};
 let calls=0;
 const publicVerification=async req=>{
  const headers=await req.allHeaders();
  assert.equal(headers.authorization,undefined);assert.equal(headers.cookie,undefined);
  assert.deepEqual(req.postDataJSON(),{p_category:'license',p_reference:ref,p_fingerprint:fingerprint,p_number:'G44-SYNTHETIC'});
  calls++;
  return {body:calls===1?{...valid,full_name:'SYNTHETIC-PRIVATE'}:valid};
 };
 await withFixture({viewport:{width:390,height:844},publicVerification},async page=>{
  await page.goto(appUrl+'/verify-license?untrusted=ignored#type=license&ref='+ref+'&sha='+fingerprint);
  await page.getByLabel('Numéro exact imprimé sur la licence').fill('G44-SYNTHETIC');
  await page.getByRole('button',{name:'Vérifier gratuitement'}).click();
  await page.getByText('Vérification indisponible. Réessayez en ligne.',{exact:true}).waitFor();
  assert.equal(await page.getByText('SYNTHETIC-PRIVATE',{exact:true}).count(),0);
  assert.equal(new URL(page.url()).hash,'');assert.equal(new URL(page.url()).search,'');
  await page.getByRole('button',{name:'Vérifier gratuitement'}).click();
  await page.getByRole('heading',{name:'Preuve de délivrance authentifiée'}).waitFor();
  await page.context().setOffline(true);
  await page.getByRole('heading',{name:'Preuve de délivrance authentifiée'}).waitFor({state:'detached'});
  await page.getByText('La connexion est nécessaire pour un contrôle fiable.',{exact:true}).waitFor();
  assert.equal(calls,2);
  await page.context().setOffline(false);
  assert.equal(await page.getByRole('heading',{name:'Preuve de délivrance authentifiée'}).count(),0);
 });
});

const financeClub='00000000-0000-4000-8000-000000000051';
const financeOther='00000000-0000-4000-8000-000000000052';
test('G45 club finance scopes every read, retries the same operation and clears data offline',{timeout:90000},async()=>{
 const reads=[],bookings=[];
 const financeFixture=async(req,url,method)=>{
  if(url.pathname==='/rest/v1/rpc/g45_finance_clubs')return {body:[{club_id:financeClub,club_name:'Club synthétique G45',can_write:true}]};
  if(url.pathname==='/rest/v1/rpc/g45_finance_periods'){reads.push(req.postDataJSON().p_club);return {body:[]};}
  if(url.pathname==='/rest/v1/rpc/g45_finance_book'){const body=req.postDataJSON();bookings.push(body);return bookings.length===1?{status:503,body:{message:'Synthetic timeout'}}:{body:body.p_id};}
  if(['/rest/v1/club_transactions','/rest/v1/club_budgets'].includes(url.pathname)&&method==='GET'){reads.push(url.searchParams.get('club_id'));return {body:[]};}
 };
 await withFixture({viewport:{width:1440,height:900},session:true,profileOverride:{role:'club',club_id:financeClub,is_admin:false,is_super_admin:false},financeFixture},async page=>{
  await page.goto(appUrl+'/club-finance');
  await page.getByText('Club synthétique G45',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Nouvelle transaction'}).click();
  await page.getByPlaceholder('Description de la transaction').fill('Cotisation synthétique G45');
  await page.getByPlaceholder('0',{exact:true}).fill('200');
  await page.getByRole('button',{name:'Enregistrer',exact:true}).click();
  await page.getByText('Écriture non confirmée. Réessayez la même opération.',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Enregistrer',exact:true}).click();
  await page.getByText('Transaction enregistrée',{exact:true}).waitFor();
  assert.equal(bookings.length,2);assert.deepEqual(bookings[0],bookings[1]);assert.equal(bookings[0].p_club,financeClub);
  assert.ok(reads.length>=3&&reads.every(r=>r===financeClub||r==='eq.'+financeClub));
  await page.context().setOffline(true);
  await page.getByText('Connexion requise pour consulter et modifier la comptabilité. Aucune écriture financière n’est mise en file hors ligne.').waitFor();
  assert.equal(await page.getByText('Club synthétique G45',{exact:true}).count(),0);
  assert.equal(await page.getByRole('button',{name:'Nouvelle transaction'}).isDisabled(),true);
 });
});

test('G45 club budget creation binds the club and creator and retries the same operation ID',{timeout:90000},async()=>{
 const attempts=[];
 const financeFixture=async(req,url,method)=>{
  if(url.pathname==='/rest/v1/rpc/g45_finance_clubs')return {body:[{club_id:financeClub,club_name:'Club synthétique G45',can_write:true}]};
  if(url.pathname==='/rest/v1/rpc/g45_finance_periods')return {body:[]};
  if(url.pathname==='/rest/v1/club_budgets'&&method==='POST'){
   const body=req.postDataJSON();attempts.push(body);
   return attempts.length===1?{status:503,body:{message:'Synthetic timeout'}}:{body:{id:body.id}};
  }
  if(['/rest/v1/club_transactions','/rest/v1/club_budgets'].includes(url.pathname)&&method==='GET')return {body:[]};
 };
 await withFixture({viewport:{width:1440,height:900},session:true,profileOverride:{role:'club',club_id:financeClub,is_admin:false,is_super_admin:false},financeFixture},async page=>{
  await page.goto(appUrl+'/club-finance');
  await page.getByRole('button',{name:'Budgets',exact:true}).click();
  await page.getByRole('button',{name:'Nouveau budget',exact:true}).click();
  await page.getByRole('spinbutton').fill('3000');
  await page.getByPlaceholder('Ex. fonctionnement du club').fill('Budget synthétique G45');
  await page.getByRole('button',{name:'Enregistrer',exact:true}).click();
  await page.getByText('Budget non confirmé.',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Enregistrer',exact:true}).click();
  await page.getByText('Budget créé.',{exact:true}).waitFor();
  assert.equal(attempts.length,2);
  assert.deepEqual(attempts[0],attempts[1]);
  assert.equal(attempts[0].club_id,financeClub);
  assert.equal(attempts[0].created_by,user.id);
  assert.equal(attempts[0].allocated_amount,3000);
  assert.match(attempts[0].id,/^[0-9a-f-]{36}$/i);
 });
});
test('G45 club finance maps reversal, budget archive and month close to club-scoped RPC contracts',{timeout:90000},async()=>{
 const reverseCalls=[],archiveCalls=[],closeCalls=[];
 const transaction={id:'00000000-0000-4000-8000-000000000061',club_id:financeClub,year:new Date().getFullYear(),month:5,
  transaction_date:new Date(new Date().getFullYear(),4,10).toISOString().slice(0,10),type:'revenu',category:'autre',label:'Revenu synthétique',
  amount:500,status:'confirme',member_id:null,reference:null,notes:null,created_at:new Date().toISOString(),reversal_of:null};
 const budget={id:'00000000-0000-4000-8000-000000000062',club_id:financeClub,year:new Date().getFullYear(),month:5,
  category:'autre',label:'Budget synthétique',allocated_amount:3000,notes:null,created_at:new Date().toISOString(),archived_at:null};
 let closed=false;
 const financeFixture=async(req,url,method)=>{
  if(url.pathname==='/rest/v1/rpc/g45_finance_clubs')return {body:[{club_id:financeClub,club_name:'Club synthétique G45',can_write:true}]};
  if(url.pathname==='/rest/v1/rpc/g45_finance_periods')return {body:closed?[{month:5,closed_at:new Date().toISOString()}]:[]};
  if(url.pathname==='/rest/v1/rpc/g45_finance_reverse'){const body=req.postDataJSON();reverseCalls.push(body);return {body:'00000000-0000-4000-8000-000000000063'};}
  if(url.pathname==='/rest/v1/rpc/g45_finance_archive_budget'){const body=req.postDataJSON();archiveCalls.push(body);return {body:body.p_id};}
  if(url.pathname==='/rest/v1/rpc/g45_finance_close'){const body=req.postDataJSON();closeCalls.push(body);closed=true;return {body:true};}
  if(url.pathname==='/rest/v1/club_transactions'&&method==='GET')return {body:[transaction]};
  if(url.pathname==='/rest/v1/club_budgets'&&method==='GET')return {body:[budget]};
 };
 await withFixture({viewport:{width:1440,height:900},session:true,profileOverride:{role:'club',club_id:financeClub,is_admin:false,is_super_admin:false},financeFixture},async page=>{
  await page.goto(appUrl+'/club-finance');
  await page.getByRole('button',{name:'Transactions',exact:true}).click();
  page.once('dialog',dialog=>dialog.accept('Motif synthétique G45'));
  await page.getByLabel('Annuler ou contrepasser').click();
  await page.getByText('Rectification enregistrée.',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Budgets',exact:true}).click();
  page.once('dialog',dialog=>dialog.accept('Archivage synthétique G45'));
  await page.getByRole('button',{name:'Archiver le budget Budget synthétique'}).click();
  await page.getByText('Budget archivé.',{exact:true}).waitFor();
  await page.getByLabel('Mois de clôture').selectOption('5');
  page.once('dialog',dialog=>dialog.accept());
  await page.getByRole('button',{name:'Clôturer le mois',exact:true}).click();
  await page.getByText('Période clôturée.',{exact:true}).waitFor();
  assert.deepEqual(reverseCalls,[{p_club:financeClub,p_id:transaction.id,p_reason:'Motif synthétique G45'}]);
  assert.deepEqual(archiveCalls,[{p_club:financeClub,p_id:budget.id,p_reason:'Archivage synthétique G45'}]);
  assert.deepEqual(closeCalls,[{p_club:financeClub,p_year:new Date().getFullYear(),p_month:5}]);
 });
});
test('G45 league chooses a club before reads and remains read-only',{timeout:90000},async()=>{
 const reads=[];
 const financeFixture=async(req,url,method)=>{
  if(url.pathname==='/rest/v1/rpc/g45_finance_clubs')return {body:[{club_id:financeClub,club_name:'Club A',can_write:false},{club_id:financeOther,club_name:'Club B',can_write:false}]};
  if(url.pathname==='/rest/v1/rpc/g45_finance_periods'){reads.push(req.postDataJSON().p_club);return {body:[]};}
  if(['/rest/v1/club_transactions','/rest/v1/club_budgets'].includes(url.pathname)&&method==='GET'){reads.push(url.searchParams.get('club_id'));return {body:[]};}
 };
 await withFixture({viewport:{width:1440,height:900},session:true,profileOverride:{role:'ligue',is_admin:false,is_super_admin:false},financeFixture},async page=>{
  await page.goto(appUrl+'/club-finance');
  await page.getByLabel('Club du registre').waitFor();
  assert.equal(reads.length,0);
  await page.getByLabel('Club du registre').selectOption(financeOther);
  await page.getByText('Club B · Consultation uniquement',{exact:true}).waitFor();
  assert.ok(reads.length>=3&&reads.every(r=>r===financeOther||r==='eq.'+financeOther));
  assert.equal(await page.getByRole('button',{name:'Nouvelle transaction'}).isDisabled(),true);
 });
});
