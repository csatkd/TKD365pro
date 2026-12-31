import {mkdirSync,writeFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../../',import.meta.url));
const revision=spawnSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).stdout?.trim()??'';
if(!/^[a-f0-9]{40}$/.test(revision))throw Error('G45.13.09 requires an exact Git SHA');

const probe=(command,args=['--version'])=>{
 const result=spawnSync(command,args,{encoding:'utf8',timeout:5000,windowsHide:true});
 return {
  available:!result.error&&result.status===0,
  version:!result.error?(result.stdout||result.stderr||'').trim().split('\\n')[0].slice(0,200):'',
  timedOut:result.error?.code==='ETIMEDOUT'
 };
};

export function assessHostCapabilities(input){
 const required=['node','php','postgresClient','postgrest'];
 const checks=input?.checks??{};
 const missing=required.filter(key=>checks[key]?.available!==true);
 return {
  schema:1,
  scope:'g45.13.09-local-host-preflight-only',
  target:input?.target??'unknown',
  hostIdentityVerified:false,
  hostAccessAuthorized:false,
  productionAccess:0,
  productionCredentialsRead:0,
  servicesStarted:0,
  migrationsExecuted:0,
  checks,
  missingPrerequisites:missing,
  compatibilityStatus:'not-qualified',
  publication:'blocked',
  reason:'A local executable inventory cannot prove cPanel/VPS configuration, service permissions, network policy, persistence, TLS, backups or operational continuity.'
 };
}

const checks={
 node:probe(process.execPath,['--version']),
 php:probe('php',['--version']),
 postgresClient:probe('psql',['--version']),
 postgrest:probe('postgrest',['--version']),
 webServer:probe('apachectl',['-v']),
 serviceManager:probe('systemctl',['--version'])
};
const report={
 ...assessHostCapabilities({target:'github-actions-runner',checks}),
 revision,
 platform:process.platform,
 architecture:process.arch,
 runtime:{node:process.version},
};
const out=resolve(root,'quality-results/reception');
mkdirSync(out,{recursive:true});
writeFileSync(resolve(out,'g451309-host-preflight.json'),JSON.stringify(report,null,2)+'\\n');
console.log(JSON.stringify(report,null,2));
