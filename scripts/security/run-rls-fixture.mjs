import { mkdtempSync, mkdirSync, readdirSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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
// PostgreSQL roles are cluster-wide, not database-local. Each fixture gets
// its own cluster (also preventing any schema/policy contamination).
const fixtures = [
  {file:'rls-fixture.sql', markers:['RLS_FIXTURE_PASSED:','PSS_ATOMIC_FIXTURE_PASSED:']},
  {file:'phase25-fixture.sql', markers:['PHASE23_FIXTURE_PASSED:','PHASE25_FIXTURE_PASSED:']},
];
for (const fixture of fixtures) {
  const dir=mkdtempSync(join(tmpdir(),'tkd365-fixture-'));
  const data=join(dir,'data'), socket=join(dir,'socket');
  let started=false;
  try {
    mkdirSync(socket,{mode:0o700});
    if (!/^\/[A-Za-z0-9/_.-]+$/.test(dir)) throw Error('Unsupported temporary directory path');
    const env={PATH:'/usr/bin:/bin',HOME:dir,LANG:'C',LC_ALL:'C',TZ:'UTC'};
    const run=(exe,args,timeout=45000)=>{
      const r=spawnSync(join(bin,exe),args,{env,encoding:'utf8',timeout,maxBuffer:1024*1024});
      if(r.error||r.status!==0)throw Error(fixture.file+': '+exe+' failed: '+String(r.error??r.stderr).slice(-5000));
      return (r.stdout??'')+(r.stderr??'');
    };
    try {
      run('initdb',['-D',data,'--username=fixture_admin','--auth-local=trust','--auth-host=reject','--no-locale','--encoding=UTF8']);
      run('pg_ctl',['-D',data,'-l',join(dir,'postgres.log'),'-o',"-F -h '' -k "+socket+" -p 17653",'-w','-t','20','start']);
      started=true;
      const result=run('psql',['-X','-w','-h',socket,'-p','17653','-U','fixture_admin','-d','postgres','-v','ON_ERROR_STOP=1','-f',fileURLToPath(new URL('./'+fixture.file,import.meta.url))]);
      if(!fixture.markers.every(marker=>result.includes(marker)))throw Error(fixture.file+': fixture verdict missing');
      console.log(result.split('\n').filter(line=>fixture.markers.some(marker=>line.includes(marker))).join('\n'));
    } finally {
      if(started||existsSync(join(data,'postmaster.pid')))run('pg_ctl',['-D',data,'-m','fast','-w','-t','15','stop']);
    }
  } finally {
    rmSync(dir,{recursive:true,force:true});
  }
}
