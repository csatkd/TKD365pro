import { mkdtempSync, mkdirSync, readdirSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

// Purely local isolated cluster; never inherit PGHOST, DATABASE_URL,
// connection strings, tokens, options or any destination from the caller.
if (process.argv.length !== 2) throw Error('No arguments accepted');
if (process.getuid?.() === 0) throw Error('Run the disposable fixture as a non-root user');
const installed = '/usr/lib/postgresql';
const candidates = existsSync(installed)
  ? readdirSync(installed).filter(n => /^\d+$/.test(n) && Number(n)>=15).sort((a,b)=>Number(b)-Number(a))
  : [];
const bin = candidates.map(v=>join(installed,v,'bin'))
  .find(p=>['initdb','pg_ctl','psql'].every(x=>existsSync(join(p,x))));
if (!bin) throw Error('PostgreSQL >=15 binaries unavailable; fixture cannot be marked passed');
const dir=mkdtempSync(join(tmpdir(),'tkd365-fixture-'));
const data=join(dir,'data'), socket=join(dir,'socket');
mkdirSync(socket,{mode:0o700});
if (!/^\/[A-Za-z0-9/_.-]+$/.test(dir)) throw Error('Unsupported temporary directory path');
const env={PATH:'/usr/bin:/bin',HOME:dir,LANG:'C',LC_ALL:'C',TZ:'UTC'};
const run=(exe,args,timeout=45000)=>{
  const r=spawnSync(join(bin,exe),args,{env,encoding:'utf8',timeout,maxBuffer:1024*1024});
  if(r.error||r.status!==0)throw Error(exe+' failed: '+String(r.error??r.stderr).slice(0,3500));
  return (r.stdout??'')+(r.stderr??'');
};
let started=false;
try {
  run('initdb',['-D',data,'--username=fixture_admin','--auth-local=trust','--auth-host=reject','--no-locale','--encoding=UTF8']);
  // No network listeners, private 0700 Unix socket, no pre-existing database.
  run('pg_ctl',['-D',data,'-l',join(dir,'postgres.log'),'-o',"-F -h '' -k "+socket+" -p 17653",'-w','-t','20','start']);
  started=true;
  const result=run('psql',['-X','-w','-h',socket,'-p','17653','-U','fixture_admin','-d','postgres','-v','ON_ERROR_STOP=1','-f',fileURLToPath(new URL('./rls-fixture.sql',import.meta.url))]);
  if(!result.includes('RLS_FIXTURE_PASSED:') || !result.includes('PSS_ATOMIC_FIXTURE_PASSED:') || !result.includes('COMPETITION_ENTRY_RLS_FIXTURE_PASSED:') || !result.includes('KYORUGI_REGISTRATION_RLS_FIXTURE_PASSED:') || !result.includes('PHASE37_ATHLETE_ENTRY_OWNERSHIP_FIXTURE_PASSED:') || !result.includes('PHASE38_ATHLETE_ENTRY_INSERT_FIXTURE_PASSED:') || !result.includes('PHASE39_ATHLETE_ENTRY_ACL_FIXTURE_PASSED:') || !result.includes('PHASE40A_WEIGH_IN_RLS_PASSED:') || !result.includes('PHASE40A_ACTUAL_MIGRATION_PASSED:'))throw Error('Fixture verdict missing');
  console.log(result.split('\n').filter(x=>x.includes('RLS_FIXTURE_PASSED')||x.includes('PSS_ATOMIC_FIXTURE_PASSED')||x.includes('COMPETITION_ENTRY_RLS_FIXTURE_PASSED')||x.includes('KYORUGI_REGISTRATION_RLS_FIXTURE_PASSED')||x.includes('PHASE37_ATHLETE_ENTRY_OWNERSHIP_FIXTURE_PASSED')||x.includes('PHASE38_ATHLETE_ENTRY_INSERT_FIXTURE_PASSED')||x.includes('PHASE40A_WEIGH_IN_RLS_PASSED')||x.includes('PHASE40A_ACTUAL_MIGRATION_PASSED')||x.includes('synthetic authenticated identities')).join('\n'));
} finally {
  // pg_ctl can have started postgres before raising an error; use its private
  // data directory to stop it even when startup reporting was interrupted.
  if(started||existsSync(join(data,'postmaster.pid')))run('pg_ctl',['-D',data,'-m','fast','-w','-t','15','stop']);
  rmSync(dir,{recursive:true,force:true});
}
