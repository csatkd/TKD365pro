// Fixture-only, audited local browser demonstration. No production API starts.
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { lstat,readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { verifyHandoff } from '../release/release-handoff.mjs';
import { FIXTURE_ORIGIN } from '../quality/plan.mjs';

export const demoScenes=Object.freeze([
  {id:'connexion',role:'guest',path:'/competition-command-center',heading:'Connexion'},
  {id:'supervision',role:'super_admin',path:'/competition-command-center',heading:'Centre de Commandement'},
  {id:'tatami',role:'arbitre',path:'/tatami-scoring',heading:'Gestion des Aires de Combat'},
  {id:'pss-arbitre',role:'arbitre',path:'/pss-interface',heading:'Interface PSS Daedo & KPNP'},
  {id:'pss-federation',role:'federation',path:'/pss-interface',heading:'Interface PSS Daedo & KPNP'},
  {id:'acces-suspendu',role:'inactive',path:'/competition-command-center',heading:'Accès suspendu'},
].map(Object.freeze));
export const DEMO_LABEL='DÉMONSTRATION LOCALE — DONNÉES FICTIVES — LECTURE SEULE';
const excluded=/^\/(?:api|rest\/v1|auth\/v1|storage\/v1|functions\/v1|graphql\/v1)(?:\/|$)/i;
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.avif':'image/avif','.gif':'image/gif','.woff2':'font/woff2','.woff':'font/woff','.ttf':'font/ttf','.ico':'image/x-icon','.txt':'text/plain; charset=utf-8'};
const csp=["default-src 'self'","script-src 'self' 'unsafe-inline'","style-src 'self' 'unsafe-inline'","connect-src 'self' "+FIXTURE_ORIGIN,"img-src 'self' data: blob:","font-src 'self' data:","worker-src 'none'","frame-src 'none'","object-src 'none'","base-uri 'none'","form-action 'none'"].join('; ');
const extension=p=>p.match(/\.[A-Za-z0-9]+$/)?.[0].toLowerCase()??'';
function pathFromRequest(raw){
  if(typeof raw!=='string'||!raw.startsWith('/')||raw.startsWith('//')||raw.includes('#'))return null;
  try{
    const name=decodeURIComponent(raw.split('?')[0]);
    if(name.startsWith('//')||name.includes('\\')||/[\x00-\x20\x7f?#]/.test(name)||name.includes('//')||name.split('/').some(part=>part.startsWith('.')))return null;
    return name;
  }catch{return null;}
}
/** Reject hidden/API paths even if an audited file exists; fallback only for
 * ordinary SPA routes. The caller's manifest supplies the complete allowlist. */
export function demoStaticRoute(raw,method,files){
  if(!['GET','HEAD'].includes(method))return {status:405};
  const name=pathFromRequest(raw);
  if(!name||excluded.test(name))return {status:404};
  const file=name.slice(1);
  if(files.has(file))return {status:200,file};
  if(name==='/')return {status:200,file:'index.html'};
  if(name.startsWith('/assets/')||extension(name))return {status:404};
  if(!/^\/[a-zA-Z0-9_/-]+$/.test(name))return {status:404};
  return {status:200,file:'index.html'};
}

/** Only fixture mode can serve bytes. Every response rechecks size/digest.
 * The private verified handoff must not be modified concurrently. */
export async function startDemoServer({directory,manifest,revision}){
  await verifyHandoff({directory,trustedManifest:manifest,revision,mode:'fixture'});
  const files=new Map(manifest.web.files.map(f=>[f.path,f]));
  if(!files.has('index.html'))throw Error('Fixture web entry missing');
  const web=join(directory,'web');
  let origin,localHost;
  const server=createServer(async(req,res)=>{
    const headers={'cache-control':'no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer','content-security-policy':csp,'x-frame-options':'DENY','x-tkd365-demo':'synthetic-read-only'};
    try{
      if(req.headers.host!==localHost){res.writeHead(421,headers).end();return;}
      const route=demoStaticRoute(req.url,req.method,files);
      if(route.status!==200){res.writeHead(route.status,headers).end();return;}
      const record=files.get(route.file);
      if(!record||record.bytes>64*1024*1024)throw Error('Fixture entry refused');
      const path=join(web,record.path),info=await lstat(path);
      if(!info.isFile()||info.isSymbolicLink()||info.size!==record.bytes)throw Error('Fixture file changed');
      const bytes=await readFile(path);
      if(bytes.length!==record.bytes||digest(bytes)!==record.sha256)throw Error('Fixture bytes changed');
      res.writeHead(200,{...headers,'content-type':types[extension(route.file)]??'application/octet-stream','content-length':bytes.length});
      res.end(req.method==='HEAD'?undefined:bytes);
    }catch{if(!res.headersSent)res.writeHead(503,headers);res.end();}
  });
  await new Promise((ok,bad)=>{server.once('error',bad);server.listen(0,'127.0.0.1',ok);});
  localHost='127.0.0.1:'+server.address().port;origin='http://'+localHost;
  return {origin,close:async()=>{server.closeAllConnections();await new Promise(ok=>server.close(ok));}};
}

const roles=new Set(demoScenes.map(s=>s.role));
const identities={super_admin:'00000000-0000-4000-8000-000000000011',federation:'00000000-0000-4000-8000-000000000021',arbitre:'00000000-0000-4000-8000-000000000031',inactive:'00000000-0000-4000-8000-000000000041'};
const compId='00000000-0000-4000-8000-000000000012',slotId='00000000-0000-4000-8000-000000000013';
export function demoIdentity(role,now=Date.now()){
  if(!roles.has(role))throw Error('Unknown demonstration role');
  if(role==='guest')return null;
  const id=identities[role],email=role+'@example.invalid',appRole=role==='arbitre'?'arbitre':'federation';
  const user={id,aud:'authenticated',role:'authenticated',email,email_confirmed_at:'2026-01-01T00:00:00Z',app_metadata:{},user_metadata:{},created_at:'2026-01-01T00:00:00Z'};
  const profile={id,email,full_name:'Profil fictif '+role,role:appRole,is_active:role!=='inactive',is_admin:role==='super_admin',is_super_admin:role==='super_admin',profile_completed_at:'2026-01-01T00:00:00Z'};
  const exp=Math.floor(now/1000)+3600;
  const signedLike='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.'+Buffer.from(JSON.stringify({aud:'authenticated',role:'authenticated',sub:id,exp})).toString('base64url')+'.Zml4dHVyZQ';
  return {user,profile,session:{access_token:signedLike,refresh_token:'fixture-refresh-token',token_type:'bearer',expires_in:3600,expires_at:exp,user}};
}
// No credential, request body, URL query or path value is ever mirrored.
const knownTables=new Set(['user_profiles','competitions','tatami_sessions','tatami_match_slots','competition_categories','medical_incidents','match_protests','notifications','pss_data_feeds']);
const rows=(table,identity,now)=>{
  if(table==='user_profiles')return [identity.profile];
  if(table==='competitions')return [{id:compId,name:'Compétition synthétique',date_start:new Date(now).toISOString(),status:'en cours'}];
  if(table==='tatami_sessions')return [{id:'session-fixture',competition_id:compId,tatami_number:1,tatami_name:'Recette',tatami_status:'idle',is_running:false,current_match_id:null,updated_at:new Date(now).toISOString(),red_score:0,blue_score:0,red_gam_jeom:0,blue_gam_jeom:0,time_remaining_secs:120,round_number:1,red_athlete:'',blue_athlete:'',red_club:'',blue_club:'',category_name:'',round_name:'',referee_name:''}];
  if(table==='tatami_match_slots')return [{id:slotId,competition_id:compId,tatami_number:1,category_name:'Catégorie fictive',match_id:'match-fixture',red_athlete:'Athlète fictif A',blue_athlete:'Athlète fictif B',round_name:'Tour',scheduled_time:new Date(now+300000).toISOString(),duration_minutes:5,slot_status:'scheduled',called_at:null}];
  if(table==='competition_categories')return [{id:'category-fixture',competition_id:compId,name:'Catégorie fictive',comp_type:'Combat'}];
  return [];
};
const cors={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'GET,HEAD,OPTIONS,POST','access-control-expose-headers':'content-range,range-unit','cache-control':'no-store'};
const response=(status,data,extra={})=>({kind:'respond',status,data,headers:{...cors,...extra}});
/** Every non-local request is either answered in process or aborted. Only one
 * named read-only RPC POST is emulated; there is never a forwarding path. */
export function demoRequest({url,method,origin,role,accept='',now=Date.now()}){
  let u;
  try{u=new URL(url);}catch{return {kind:'abort'};}
  if(!roles.has(role))return {kind:'abort'};
  if(u.origin===origin){
    if(/^\/api(?:\/|$)/i.test(u.pathname))return response(['GET','HEAD'].includes(method)?404:403,{message:'Démonstration en lecture seule'});
    return ['GET','HEAD'].includes(method)?{kind:'local-static'}:response(403,{message:'Démonstration en lecture seule'});
  }
  if(u.origin!==FIXTURE_ORIGIN)return {kind:'abort'};
  if(method==='OPTIONS')return response(204,null);
  const identity=demoIdentity(role,now);
  if(u.pathname==='/auth/v1/user'&&method==='GET')return identity?response(200,identity.user):response(401,{message:'Session fictive absente'});
  if(u.pathname==='/rest/v1/rpc/get_my_organizer_access'&&method==='POST'){
    return identity?.profile.is_active?response(200,{}):response(403,{message:'Accès fictif refusé'});
  }
  if(!['GET','HEAD'].includes(method))return response(403,{message:'Démonstration en lecture seule'});
  if(!identity)return response(401,{message:'Session fictive absente'});
  const match=u.pathname.match(/^\/rest\/v1\/([a-z0-9_]+)$/);
  if(!match||!knownTables.has(match[1]))return response(404,{message:'Scénario non simulé'});
  const table=match[1];
  if(!identity.profile.is_active&&table!=='user_profiles')return response(403,{message:'Accès fictif refusé'});
  const data=rows(table,identity,now);
  const range=data.length?'0-'+(data.length-1)+'/'+data.length:'*/0';
  return response(200,accept.includes('pgrst.object')?(data[0]??null):data,{'content-range':range,'range-unit':'items'});
}
