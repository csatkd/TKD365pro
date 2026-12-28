// Phase 33: strictly offline topology and split configuration review.
// Never sources a file, resolves DNS, opens a connection or deploys.
import { constants } from 'node:fs';
import { lstat,open,realpath,mkdir,writeFile,rm } from 'node:fs/promises';
import { join,resolve,dirname,basename,sep } from 'node:path';
import { evaluateStagingConfig } from './staging-preflight.mjs';
import { qualityPlan,qualityVerdict } from '../quality/plan.mjs';
const revisionOk=v=>typeof v==='string'&&/^[a-f0-9]{40}$/.test(v);
const exact=(obj,keys)=>!!obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).length===keys.length&&keys.every(k=>Object.hasOwn(obj,k));
const json=v=>JSON.stringify(v,null,2)+'\n';
const targets=['cpanel','vps'];
const project=v=>typeof v==='string'&&/^[a-z0-9]{20}$/.test(v)&&!v.includes('replace')&&new Set(v).size>=5;
const canonicalProject=ref=>'https://'+ref+'.supabase.co';
const account=v=>typeof v==='string'&&/^[a-z][a-z0-9_-]{2,31}$/.test(v)&&!['root','admin','replace','www-data','nobody'].includes(v);
function site(v,fixture){
 try{
  if(typeof v!=='string'||v.length>253)return false;
  const u=new URL(v),h=u.hostname;
  if(u.protocol!=='https:'||u.origin!==v||u.port||u.username||u.password||!h.includes('.')||h.endsWith('.')||h.endsWith('.supabase.co')||!/^([a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(h))return false;
  return fixture?h.endsWith('.invalid'):!/(?:^|\.)(?:invalid|localhost|test|example|local)$/.test(h)&&!/(?:^|\.)example\.(?:com|org|net)$/.test(h);
 }catch{return false;}
}
const pathOk=v=>typeof v==='string'&&v.length<=180&&/^\/(?:[a-zA-Z0-9_-]+\/)+[a-zA-Z0-9_.-]+$/.test(v)&&v.split('/').every(p=>p!=='.'&&p!=='..')&&!/^\/(?:tmp|var\/tmp|dev|proc|sys|run)(?:\/|$)/.test(v);
const separatePaths=paths=>paths.every(pathOk)&&paths.every((p,i)=>paths.every((q,j)=>i===j||(p!==q&&!p.startsWith(q+'/')&&!q.startsWith(p+'/'))));
const hostKeys=['account','webRoot','apiRoot','secretRoot','backupRoot'];
const topKeys=['schema','scope','revision','target','development','staging','production','restore','hosting'];
export const webKeys=Object.freeze(['NODE_ENV','PORT','BASE_PATH','VITE_SITE_URL','VITE_SUPABASE_URL','VITE_SUPABASE_ANON_KEY']);
const apiRequired=['TKD365_ENVIRONMENT','NODE_ENV','PORT','SITE_URL','CORS_ORIGINS','SUPABASE_URL','TKD365_EXPECTED_SUPABASE_ORIGIN','SUPABASE_ANON_KEY','SUPABASE_SERVICE_ROLE_KEY','TKD365_BIND_HOST'];
const apiOptional=['TKD365_CLAMD_SOCKET','TKD365_CLAMD_LOCAL_PORT','TKD365_SHUTDOWN_GRACE_MS','TKD365_OPS_TOKEN','PSS_WEBHOOK_API_KEY','CRON_SECRET','TKD365_CRON_USER_ID','SESSION_SECRET'];
const apiAllowed=new Set([...apiRequired,...apiOptional]);
const blocked=Object.freeze({publication:'blocked',realDataPilot:'blocked',stagingApproval:'not-granted',liveVerification:'required'});
const common=(target,revision)=>({schema:1,scope:'offline-staging-layout',target,revision,...blocked});
export function emptyTopology(revision,target){
 if(!revisionOk(revision)||!targets.includes(target))throw Error('Invalid kit options');
 const host=()=>({account:null,webRoot:null,apiRoot:null,secretRoot:null,backupRoot:null});
 return {schema:1,scope:'isolated-staging-plan',revision,target,development:{mode:'local-fixture',site:null,projectRef:null},staging:{site:null,projectRef:null},production:{site:null,projectRef:null},restore:{projectRef:null},hosting:{staging:host(),production:host()}};
}
const own=(o,k)=>Object.hasOwn(o,k);
function onlyKeys(o,allowed,required){
 return !!o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).every(k=>allowed.has(k))&&required.every(k=>own(o,k));
}
/** Deliberate minimal dotenv grammar, no interpolation, commands, duplicate
 * declarations, quotes, continuations or hidden override; never shell source. */
export function parseStrictEnv(text){
 if(typeof text!=='string'||text.length===0||text.length>65536||text.includes('\0')||text.charCodeAt(0)===0xfeff)throw Error('Env syntax refused');
 const out=Object.create(null);
 for(const line of text.split(/\r?\n/)){
  if(!line.trim()||/^\s*#/.test(line))continue;
  const m=/^([A-Z][A-Z0-9_]*)=([A-Za-z0-9_./:+-]{1,4096})$/.exec(line);
  if(!m||own(out,m[1]))throw Error('Env syntax refused');
  out[m[1]]=m[2];
 }
 return out;
}
const validSecret=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{43,128}$/.test(v)&&new Set(v).size>=10&&!/replace|example|placeholder|change_me/i.test(v);
const placeholder=v=>typeof v!=='string'||/replace|placeholder|change_me/i.test(v);
export function evaluateStagingLayout(topology,web,api,{revision,target,fixture=false}={}){
 const checks=[],add=(id,passed)=>checks.push({id,passed:!!passed});
 const t=topology??{},d=t.development??{},s=t.staging??{},p=t.production??{},r=t.restore??{},h=t.hosting??{},hs=h.staging??{},hp=h.production??{};
 const w=web??{},a=api??{};
 add('topology-format',exact(t,topKeys)&&t.schema===1&&t.scope==='isolated-staging-plan'&&revisionOk(revision)&&t.revision===revision&&targets.includes(target)&&t.target===target&&exact(d,['mode','site','projectRef'])&&exact(s,['site','projectRef'])&&exact(p,['site','projectRef'])&&exact(r,['projectRef'])&&exact(h,['staging','production'])&&exact(hs,hostKeys)&&exact(hp,hostKeys));
 const cloudDev=d.mode==='separate-cloud';
 add('development-isolated',d.mode==='local-fixture'?d.site===null&&d.projectRef===null:cloudDev&&site(d.site,fixture)&&project(d.projectRef));
 const projects=[s.projectRef,p.projectRef,r.projectRef,...(cloudDev?[d.projectRef]:[])];
 add('canonical-distinct-projects',projects.every(project)&&new Set(projects).size===projects.length);
 const sites=[s.site,p.site,...(cloudDev?[d.site]:[])];
 add('distinct-https-sites',sites.every(v=>site(v,fixture))&&new Set(sites).size===sites.length);
 add('separate-runtime-accounts',account(hs.account)&&account(hp.account)&&hs.account!==hp.account);
 const roots=[...hostKeys.slice(1).map(k=>hs[k]),...hostKeys.slice(1).map(k=>hp[k])];
 add('disjoint-web-api-secret-backup-roots',separatePaths(roots));
 add('web-exact-allowlist',onlyKeys(w,new Set(webKeys),webKeys)&&Object.values(w).every(v=>typeof v==='string'));
 add('api-exact-allowlist',onlyKeys(a,apiAllowed,apiRequired)&&Object.values(a).every(v=>typeof v==='string'));
 const ref=project(s.projectRef)?canonicalProject(s.projectRef):null;
 add('staging-project-bound',!!ref&&w.VITE_SUPABASE_URL===ref&&a.SUPABASE_URL===ref&&a.TKD365_EXPECTED_SUPABASE_ORIGIN===ref);
 add('staging-site-bound',site(s.site,fixture)&&w.VITE_SITE_URL===s.site&&a.SITE_URL===s.site&&a.CORS_ORIGINS===s.site);
 add('web-api-public-key-consistent',typeof w.VITE_SUPABASE_ANON_KEY==='string'&&w.VITE_SUPABASE_ANON_KEY===a.SUPABASE_ANON_KEY&&!placeholder(a.SUPABASE_ANON_KEY));
 add('explicit-runtime-mode',w.NODE_ENV==='production'&&a.NODE_ENV==='production'&&a.TKD365_ENVIRONMENT==='staging'&&w.BASE_PATH==='/'&&w.PORT===a.PORT&&typeof a.PORT==='string'&&/^\d{1,5}$/.test(a.PORT)&&Number(a.PORT)>=1&&Number(a.PORT)<=65535&&a.TKD365_BIND_HOST==='127.0.0.1');
 const secrets=[a.SUPABASE_SERVICE_ROLE_KEY,...['TKD365_OPS_TOKEN','PSS_WEBHOOK_API_KEY','CRON_SECRET','SESSION_SECRET'].filter(k=>own(a,k)).map(k=>a[k])];
 add('independent-private-credentials',typeof a.SUPABASE_SERVICE_ROLE_KEY==='string'&&!placeholder(a.SUPABASE_SERVICE_ROLE_KEY)&&secrets.slice(1).every(validSecret)&&new Set(secrets).size===secrets.length&&secrets.every(v=>v!==a.SUPABASE_ANON_KEY));
 add('cron-disabled-or-pinned',(!own(a,'CRON_SECRET')&&!own(a,'TKD365_CRON_USER_ID'))||(own(a,'CRON_SECRET')&&validSecret(a.CRON_SECRET)&&typeof a.TKD365_CRON_USER_ID==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(a.TKD365_CRON_USER_ID)&&a.TKD365_CRON_USER_ID!=='00000000-0000-0000-0000-000000000000'));
 add('no-private-material-in-web',secrets.every(v=>typeof v==='string'&&v.length>=20)&&Object.values(w).every(v=>typeof v==='string'&&!secrets.some(secret=>typeof secret==='string'&&secret.length>=20&&v.includes(secret))));
 // Explicitly check all known forbidden integration/SQL values, even if empty.
 add('no-mail-telemetry-or-direct-db-config',Object.keys({...w,...a}).every(k=>!/(?:RESEND|SMTP|DATABASE_URL|SUPABASE_DB_URL|VITE_GA|PAYMENT|SMS|WHATSAPP)/i.test(k)));
 let baseline;
 try{baseline=evaluateStagingConfig({...a,...w},{target,productionSite:p.site,productionProject:canonicalProject(p.projectRef)});}catch{baseline={checks:[],status:'blocked'};}
 add('phase28-preflight',baseline.status==='configuration-check-passed');
 return {...common(targets.includes(target)?target:'invalid',revisionOk(revision)?revision:null),status:checks.every(c=>c.passed)?'configuration-reviewable':'blocked',checks,baselineChecks:baseline.checks,mode:fixture?'synthetic':'operator-offline'};
}
async function ordinaryDirectory(path){
 const s=await lstat(path);if(!s.isDirectory()||s.isSymbolicLink())throw Error('Directory refused');
}
async function readPrivate(file,limit=65536){
 const s=await lstat(file);
 if(!s.isFile()||s.isSymbolicLink()||s.size<1||s.size>limit||(process.platform!=='win32'&&(s.mode&0o077)!==0))throw Error('Private file refused');
 const handle=await open(file,constants.O_RDONLY|constants.O_NOFOLLOW);
 try{
  const checked=await handle.stat();
  if(!checked.isFile()||checked.size!==s.size||checked.ino!==s.ino||checked.dev!==s.dev||(process.platform!=='win32'&&(checked.mode&0o077)!==0))throw Error('Input changed');
  const buf=Buffer.alloc(s.size);let offset=0;
  while(offset<buf.length){const {bytesRead}=await handle.read(buf,offset,buf.length-offset,offset);if(!bytesRead)throw Error('Input changed');offset+=bytesRead;}
  if((await handle.stat()).size!==buf.length)throw Error('Input changed');
  return buf.toString('utf8');
 }finally{await handle.close();}
}
/** Fixed names and bounded private files; no accidental reads elsewhere. */
export async function loadStagingLayout(directory,options){
 await ordinaryDirectory(directory);
 const topology=JSON.parse(await readPrivate(join(directory,'topologie.json')));
 const web=parseStrictEnv(await readPrivate(join(directory,'web.env')));
 const api=parseStrictEnv(await readPrivate(join(directory,'api.env')));
 return {topology,web,api,review:evaluateStagingLayout(topology,web,api,options)};
}
export async function reviewStagingDirectory(directory,options){
 return (await loadStagingLayout(directory,options)).review;
}
export async function outsideCheckout(root,path,{existing=false}={}){
 const absolute=resolve(path),parent=dirname(absolute);await ordinaryDirectory(parent);
 const trusted=await realpath(root),actual=await realpath(parent);
 if(actual===trusted||actual.startsWith(trusted+sep))throw Error('Private directory must be outside checkout');
 const output=join(actual,basename(absolute));
 if(existing){await ordinaryDirectory(output);const actualDir=await realpath(output);if(actualDir===trusted||actualDir.startsWith(trusted+sep))throw Error('Directory inside checkout');}
 return output;
}
export const stagingTasks=Object.freeze([
 ['AUTHORIZATION','Autorisation distincte et revue humaine de phase 32','responsable projet'],
 ['TOPOLOGY','Comparer les identifiants publics des quatre périmètres avec le tableau de bord, confirmer absence d’alias','technique'],
 ['HOST','Vérifier compte dédié, racines disjointes et accès privés sur l’hôte réel','hébergeur'],
 ['AUTH','Configurer Auth uniquement en recette : redirections, profils fictifs, confirmation et SMTP neutralisés','technique / protection'],
 ['SQL','Reconstituer schéma depuis le dépôt, appliquer uniquement après autorisation sur recette, vérifier RLS','technique / protection'],
 ['STORAGE','Buckets privés, politiques et scanner sur objets fictifs, aucun document réel','protection'],
 ['NETWORK','Valider HTTPS, proxy même origine, refus des métriques et ports privés','hébergeur'],
 ['INTEGRATIONS','Désactiver envois réels, paiement, télémétrie, courriels et endpoints externes ; périphériques PSS d’essai','technique'],
 ['RECOVERY','Sauvegarde SQL + octets, restauration en projet distinct, RPO/RTO et droits retestés','technique'],
 ['CANDIDATE','Build candidat séparé, audit des octets, revue de configuration effective et inventaire de variables','technique'],
 ['PILOT','Exécuter les 20 contrôles de Phase 29 et les parcours fictifs de Phase 30 ; aucune publication','métier / protection'],
].map(([id,task,owner])=>Object.freeze({id,task,owner})));
export async function createStagingKit(output,{revision,target}){
 const t=emptyTopology(revision,target);
 const web='# Modèle privé à copier en web.env ; jamais sourcer.\nNODE_ENV=production\nPORT=5199\nBASE_PATH=/\nVITE_SITE_URL=https://staging.example.invalid\nVITE_SUPABASE_URL=https://replace-staging-project.supabase.co\nVITE_SUPABASE_ANON_KEY=REPLACE_PUBLIC_KEY\n';
 const api='# Modèle privé à copier en api.env ; jamais copier sous la racine web.\nTKD365_ENVIRONMENT=staging\nNODE_ENV=production\nPORT=5199\nSITE_URL=https://staging.example.invalid\nCORS_ORIGINS=https://staging.example.invalid\nSUPABASE_URL=https://replace-staging-project.supabase.co\nTKD365_EXPECTED_SUPABASE_ORIGIN=https://replace-staging-project.supabase.co\nSUPABASE_ANON_KEY=REPLACE_PUBLIC_KEY\nSUPABASE_SERVICE_ROLE_KEY=REPLACE_SERVER_KEY\nTKD365_BIND_HOST=127.0.0.1\nTKD365_CLAMD_SOCKET=/run/clamav/clamd.ctl\nTKD365_SHUTDOWN_GRACE_MS=150000\n# Optionnel : code PSS, SESSION et jeton opérateur indépendants.\n# Cron désactivé par défaut ; CRON_SECRET et TKD365_CRON_USER_ID doivent être configurés ensemble.\n# JWT utilisateur court : uniquement dans le planificateur privé, jamais dans le build.\n';
 const guide=['# TKD365 Pro — Préparation de recette distincte ('+target+')','','Révision : '+revision,'','Aucun service installé, aucun compte réel, aucun secret rempli, aucune observation humaine.','',target==='cpanel'?'Exiger un compte d’hébergement distinct, HTTPS, proxy privé et scanner local ; si indisponibles, utiliser l’API/scan sur VPS via proxy même origine. Ne pas copier l’API ou le fichier de secrets sous public_html.':'Exiger un compte système dédié sans root, un service Node en boucle locale, un vhost TLS distinct et accès restreint au socket scanner.','','| Code | Action | Responsable proposé | État |','|---|---|---|---|',...stagingTasks.map(t=>'| '+[t.id,t.task,t.owner,'À préparer'].join(' | ')+' |'),'','Copier les trois exemples vers topologie.json, web.env et api.env dans un dossier privé hors dépôt/racine web. Ne jamais communiquer les clés ni les envoyer à GitHub. En cas de résultat configuration-reviewable, demander la vérification humaine des ressources. Aucune connexion ni autorisation de staging.',''].join('\n');
 await mkdir(output,{mode:0o700});
 try{
  for(const [name,content] of [['topologie.example.json',json(t)],['web.env.example',web],['api.env.example',api],['liste-preparation.md',guide]])await writeFile(join(output,name),content,{mode:0o600,flag:'wx'});
 }catch(error){await rm(output,{recursive:true,force:true});throw error;}
 return {...common(target,revision),status:'kit-prepared',files:4,tasks:stagingTasks.length};
}
export function assertInstitutionalPrerequisites(quality,report,revision,{interim=false}={}){
 const plan=qualityPlan('full'),prior=plan.slice(0,plan.findIndex(s=>s.id==='staging-layout-fixture'));
 if(!revisionOk(revision)||quality?.revision!==revision||quality.mode!=='full'||!Array.isArray(quality.results))throw Error('Quality evidence refused');
 if(interim?(quality.results.length!==prior.length||!prior.every(p=>quality.results.filter(r=>r.id===p.id&&r.status==='passed').length===1)):(quality.verdict!=='automated-passed'||qualityVerdict('full',plan,quality.results)!=='automated-passed'))throw Error('Quality incomplete');
 if(report?.revision!==revision||report.scope!=='synthetic-ci-only'||report.status!=='institutional-kit-verified'||report.blankRegister!=='review-incomplete'||report.humanObservations!==0||report.publication!=='blocked'||report.realDataPilot!=='blocked'||report.stagingApproval!=='not-granted')throw Error('Institutional proof refused');
}

/** Detect Vite dotenv overrides by existence only; no content/secret read. */
export async function buildOverridesAbsent(root){
 for(const parent of [root,join(root,'artifacts/tkd365pro')]){
  for(const name of ['.env','.env.local','.env.production','.env.production.local']){
   try{await lstat(join(parent,name));return false;}catch(error){if(error.code!=='ENOENT')return false;}
  }
 }
 return true;
}
