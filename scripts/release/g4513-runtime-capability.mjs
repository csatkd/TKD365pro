import {mkdirSync,writeFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../../',import.meta.url));
const revision=spawnSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).stdout?.trim()??'';
if(!/^[a-f0-9]{40}$/.test(revision))throw Error('G45.13 capability probe requires an exact Git SHA');
const command=(name,args=['--version'])=>{
 const result=spawnSync(name,args,{encoding:'utf8',timeout:5000});
 return {available:!result.error&&result.status===0,version:(!result.error?(result.stdout||result.stderr||'').trim().split('\n')[0].slice(0,240):'')};
};
const binaries={postgrest:command('postgrest',['--version']),docker:command('docker',['--version']),podman:command('podman',['--version']),initdb:command('initdb',['--version']),pg_ctl:command('pg_ctl',['--version']),psql:command('psql',['--version'])};
const report={schema:1,revision,scope:'g45.13.01-runner-capability-probe-only',productionAccess:0,productionCredentialsRead:0,containersStarted:0,servicesStarted:0,binaries,postgrestTransportReady:binaries.postgrest.available,postgresLocalToolsReady:binaries.initdb.available&&binaries.pg_ctl.available&&binaries.psql.available,containerRuntimeAvailable:binaries.docker.available||binaries.podman.available,integrationStatus:binaries.postgrest.available?'postgrest-binary-present-needs-isolated-smoke-test':'blocked-postgrest-binary-unavailable',publication:'blocked'};
const out=resolve(root,'quality-results/reception');mkdirSync(out,{recursive:true});writeFileSync(resolve(out,'g4513-runtime-capability.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2));
