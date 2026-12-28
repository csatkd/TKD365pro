// Real browser, isolated context and mocked responses; never forwards requests.
import { chromium } from 'playwright-core';
import { DEMO_LABEL,demoIdentity,demoRequest } from './demo-sandbox.mjs';
import { FIXTURE_ORIGIN } from '../quality/plan.mjs';

export async function openDemoBrowser(headless){
  return chromium.launch({
    ...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),headless,
    args:['--disable-background-networking','--disable-component-update','--no-first-run','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],
  });
}

/** A fresh nonpersistent context per profile. Synthetic cookies never leave
 * this context; external scripts, images, service workers and websockets cannot
 * be used as an application data transport. */
export async function openDemoScene(browser,origin,scene,{viewport={width:1440,height:900}}={}){
  const context=await browser.newContext({viewport,serviceWorkers:'block',acceptDownloads:false});
  const counters={mockReads:0,blockedWrites:0,externalAborts:0,localStatic:0};
  let closed=false;
  const close=async()=>{if(!closed){closed=true;await context.close();}};
  try{
    await context.routeWebSocket(/.*/,()=>{});
    await context.route('**/*',async route=>{
      const request=route.request(),method=request.method();
      const decision=demoRequest({url:request.url(),method,origin,role:scene.role,accept:request.headers().accept??''});
      if(decision.kind==='local-static'){counters.localStatic++;return route.continue();}
      if(decision.kind==='abort'){counters.externalAborts++;return route.abort();}
      if(!['GET','HEAD','OPTIONS'].includes(method)&&decision.status===403)counters.blockedWrites++;
      if(['GET','HEAD'].includes(method)&&decision.status===200)counters.mockReads++;
      return route.fulfill({status:decision.status,headers:decision.headers,contentType:'application/json',body:method==='HEAD'||decision.status===204?'':JSON.stringify(decision.data)});
    });
    const identity=demoIdentity(scene.role);
    if(identity)await context.addCookies([{name:'sb-'+new URL(FIXTURE_ORIGIN).hostname.split('.')[0]+'-auth-token',value:encodeURIComponent(JSON.stringify(identity.session)),url:origin}]);
    await context.addInitScript(({label,role})=>{
      const mount=()=>{
        if(!document.body||document.getElementById('tkd365-local-demo-label'))return;
        const marker=document.createElement('div');marker.id='tkd365-local-demo-label';
        marker.setAttribute('role','note');marker.setAttribute('aria-label',label);
        marker.textContent=label+' · '+role+' · Ne saisir aucune donnée réelle.';
        Object.assign(marker.style,{position:'fixed',bottom:'8px',left:'8px',right:'8px',maxWidth:'700px',margin:'0 auto',zIndex:'2147483647',border:'1px solid #facc15',background:'#111827',color:'#fff',padding:'7px 12px',font:'600 12px/1.35 system-ui,sans-serif',textAlign:'center',borderRadius:'8px',boxShadow:'0 2px 10px #0005',pointerEvents:'none'});
        document.body.appendChild(marker);
      };
      if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
    },{label:DEMO_LABEL,role:scene.role});
    const page=await context.newPage(),errors=[];
    page.on('pageerror',()=>errors.push('uncaught-browser-error'));
    page.setDefaultTimeout(35000);
    await page.goto(origin+scene.path,{waitUntil:'domcontentloaded'});
    await page.getByRole('heading',{name:scene.heading,exact:true}).first().waitFor();
    await page.getByRole('note',{name:DEMO_LABEL,exact:true}).waitFor();
    return {page,context,counters,errors,close};
  }catch(error){await close();throw error;}
}
