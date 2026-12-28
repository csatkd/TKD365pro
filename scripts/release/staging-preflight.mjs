// Offline validation only. Never source an env file, connect, deploy or print values.
import { parseEnv } from 'node:util';
import { lstat, readFile } from 'node:fs/promises';

function httpsOrigin(value) {
  try{
    const url=new URL(value);
    return url.protocol==='https:'&&!url.username&&!url.password&&url.pathname==='/'&&!url.search&&!url.hash&&url.origin===value?url.origin:null;
  }catch{return null;}
}
const key=value=>typeof value==='string'&&value.length>=20&&value.length<=4096&&!/\s|REPLACE|CHANGE_ME|EXAMPLE|PLACEHOLDER/i.test(value);
function jwtClaims(value){
  try{return JSON.parse(Buffer.from(value.split('.')[1],'base64url').toString('utf8'));}catch{return null;}
}
const legacyKey=(value,project,role)=>{
  const claims=jwtClaims(value);
  const ref=project&&new URL(project).hostname.match(/^([a-z0-9]+)\.supabase\.co$/)?.[1];
  return !!ref&&claims?.ref===ref&&claims?.role===role;
};
const publicKey=(value,project)=>key(value)&&(/^sb_publishable_[A-Za-z0-9_-]{20,}$/.test(value)||legacyKey(value,project,'anon'));
const serverKey=(value,project)=>key(value)&&(/^sb_secret_[A-Za-z0-9_-]{20,}$/.test(value)||legacyKey(value,project,'service_role'));
const validPort=value=>typeof value==='string'&&/^\d{1,5}$/.test(value)&&Number(value)>0&&Number(value)<=65535;

export function evaluateStagingConfig(env,{target,productionSite,productionProject}){
  const checks=[];
  const add=(id,passed)=>checks.push({id,passed:!!passed});
  const site=httpsOrigin(env.SITE_URL),project=httpsOrigin(env.SUPABASE_URL);
  const prodSite=httpsOrigin(productionSite),prodProject=httpsOrigin(productionProject);
  add('explicit-staging-target',['cpanel','vps'].includes(target)&&env.TKD365_ENVIRONMENT==='staging'&&env.NODE_ENV==='production');
  add('production-identifiers-provided',prodSite&&prodProject&&prodSite!==prodProject);
  add('separate-staging-site',site&&prodSite&&site!==prodSite);
  add('separate-staging-project',project&&prodProject&&project!==prodProject&&project!==site);
  add('same-build-project',project&&env.VITE_SUPABASE_URL===project&&env.TKD365_EXPECTED_SUPABASE_ORIGIN===project&&env.BASE_PATH==='/');
  add('same-site-and-cors',site&&env.VITE_SITE_URL===site&&(!env.CORS_ORIGINS||env.CORS_ORIGINS===site));
  add('public-key',publicKey(env.SUPABASE_ANON_KEY,project)&&env.VITE_SUPABASE_ANON_KEY===env.SUPABASE_ANON_KEY);
  add('private-server-key',serverKey(env.SUPABASE_SERVICE_ROLE_KEY,project)&&env.SUPABASE_SERVICE_ROLE_KEY!==env.SUPABASE_ANON_KEY);
  const privateValues=[env.SUPABASE_SERVICE_ROLE_KEY,env.TKD365_OPS_TOKEN,env.PSS_WEBHOOK_API_KEY,env.RESEND_API_KEY,env.CRON_SECRET].filter(x=>typeof x==='string'&&x.length>=20);
  const clientNames=Object.keys(env).filter(k=>k.startsWith('VITE_'));
  const clientAllow=new Set(['VITE_SUPABASE_URL','VITE_SUPABASE_ANON_KEY','VITE_SITE_URL']);
  add('no-client-secret',clientNames.every(k=>clientAllow.has(k)&&!privateValues.some(secret=>env[k]?.includes(secret))));
  const socket=env.TKD365_CLAMD_SOCKET,localPort=env.TKD365_CLAMD_LOCAL_PORT;
  add('local-scanner-endpoint',!!socket!==!!localPort&&(socket?/^\/[A-Za-z0-9/_.-]+$/.test(socket)&&!socket.split('/').includes('..'):validPort(localPort)));
  add('private-api-bind',target==='vps'?['127.0.0.1','::1'].includes(env.TKD365_BIND_HOST)&&validPort(env.PORT):(!env.TKD365_BIND_HOST||['127.0.0.1','::1'].includes(env.TKD365_BIND_HOST))&&(!env.PORT||validPort(env.PORT)));
  add('operator-token-optional',!env.TKD365_OPS_TOKEN||(/^[A-Za-z0-9_-]{43,128}$/.test(env.TKD365_OPS_TOKEN)&&key(env.TKD365_OPS_TOKEN)&&env.TKD365_OPS_TOKEN!==env.SUPABASE_SERVICE_ROLE_KEY&&env.TKD365_OPS_TOKEN!==env.SUPABASE_ANON_KEY));
  add('mail-delivery-disabled',!env.RESEND_API_KEY&&!env.SMTP_PASSWORD&&!env.SMTP_URL);
  add('no-unverified-db-connection',!env.SUPABASE_DB_URL&&!env.DATABASE_URL);
  add('shutdown-grace',!env.TKD365_SHUTDOWN_GRACE_MS||(/^\d+$/.test(env.TKD365_SHUTDOWN_GRACE_MS)&&Number(env.TKD365_SHUTDOWN_GRACE_MS)>=1000&&Number(env.TKD365_SHUTDOWN_GRACE_MS)<=180000));
  return {target:['cpanel','vps'].includes(target)?target:'invalid',scope:'offline-config-syntax-only',checks,status:checks.every(c=>c.passed)?'configuration-check-passed':'blocked',publication:'blocked'};
}
export async function checkStagingFile(file,options){
  const stat=await lstat(file);
  if(!stat.isFile()||stat.isSymbolicLink()||stat.size>65536)throw Error('Configuration file refused');
  return evaluateStagingConfig(parseEnv(await readFile(file,'utf8')),options);
}
