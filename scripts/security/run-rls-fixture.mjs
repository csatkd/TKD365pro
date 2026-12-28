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
  .find(p=>['initdb','pg_ctl','psql','pg_dump','pg_restore','createdb'].every(x=>existsSync(join(p,x))));
if (!bin) throw Error('PostgreSQL >=15 binaries unavailable; fixture cannot be marked passed');
// PostgreSQL roles are cluster-wide, not database-local. Each fixture gets
// its own cluster (also preventing any schema/policy contamination).
const fixtures = [
  {file:'rls-fixture.sql', markers:['RLS_FIXTURE_PASSED:','PSS_ATOMIC_FIXTURE_PASSED:']},
  {file:'phase25-fixture.sql', markers:['PHASE23_FIXTURE_PASSED:','PHASE25_FIXTURE_PASSED:'],restore:true},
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
      if(fixture.restore){
        // Only the synthetic local cluster is backed up. Database roles live
        // in the cluster; restore into another database with identical roles.
        const local=['-w','-h',socket,'-p','17653','-U','fixture_admin'];
        const archive=join(dir,'fixture.dump');
        // Compare deterministic row digests for all fixture tables, not counts
        // alone. Never print the raw rows or the digests.
        const snapshotSql=`SELECT jsonb_object_agg(name,digest ORDER BY name)::text FROM (
          SELECT 'storage.buckets' AS name,md5(coalesce(string_agg(to_jsonb(t)::text,E'\\n' ORDER BY to_jsonb(t)::text),'')) AS digest FROM storage.buckets t
          UNION ALL SELECT 'storage.objects',md5(coalesce(string_agg(to_jsonb(t)::text,E'\\n' ORDER BY to_jsonb(t)::text),'')) FROM storage.objects t
          UNION ALL SELECT 'user_profiles',md5(coalesce(string_agg(to_jsonb(t)::text,E'\\n' ORDER BY to_jsonb(t)::text),'')) FROM public.user_profiles t
          UNION ALL SELECT 'athletes',md5(coalesce(string_agg(to_jsonb(t)::text,E'\\n' ORDER BY to_jsonb(t)::text),'')) FROM public.athletes t
          UNION ALL SELECT 'entries',md5(coalesce(string_agg(to_jsonb(t)::text,E'\\n' ORDER BY to_jsonb(t)::text),'')) FROM public.athlete_competition_entries t
          UNION ALL SELECT 'clubs',md5(coalesce(string_agg(to_jsonb(t)::text,E'\\n' ORDER BY to_jsonb(t)::text),'')) FROM public.clubs t
          UNION ALL SELECT 'coach_roster',md5(coalesce(string_agg(to_jsonb(t)::text,E'\\n' ORDER BY to_jsonb(t)::text),'')) FROM public.coach_athlete_roster t
          UNION ALL SELECT 'dossiers',md5(coalesce(string_agg(to_jsonb(t)::text,E'\\n' ORDER BY to_jsonb(t)::text),'')) FROM public.club_competition_dossiers t
          UNION ALL SELECT 'public_registrations',md5(coalesce(string_agg(to_jsonb(t)::text,E'\\n' ORDER BY to_jsonb(t)::text),'')) FROM public.public_registrations t
          UNION ALL SELECT 'event_registrations',md5(coalesce(string_agg(to_jsonb(t)::text,E'\\n' ORDER BY to_jsonb(t)::text),'')) FROM public.event_registrations t
          UNION ALL SELECT 'club_document_metadata',md5(coalesce(string_agg(to_jsonb(t)::text,E'\\n' ORDER BY to_jsonb(t)::text),'')) FROM public.club_documents t
          UNION ALL SELECT 'club_docs',md5(coalesce(string_agg(to_jsonb(t)::text,E'\\n' ORDER BY to_jsonb(t)::text),'')) FROM public.club_registration_documents t
          UNION ALL SELECT 'inspections',md5(coalesce(string_agg(to_jsonb(t)::text,E'\\n' ORDER BY to_jsonb(t)::text),'')) FROM tkd23_private.document_inspections t
          UNION ALL SELECT 'removals',md5(coalesce(string_agg(to_jsonb(t)::text,E'\\n' ORDER BY to_jsonb(t)::text),'')) FROM tkd23_private.document_removals t
          UNION ALL SELECT 'audit',md5(coalesce(string_agg(to_jsonb(t)::text,E'\\n' ORDER BY to_jsonb(t)::text),'')) FROM tkd23_private.document_audit t
        ) s`;
        const snapshot=db=>JSON.parse(run('psql',['-X',...local,'-d',db,'-At','-v','ON_ERROR_STOP=1','-c',snapshotSql]).trim());
        const before=snapshot('postgres');
        run('pg_dump',[...local,'-d','postgres','--format=custom','--file',archive]);
        run('createdb',[...local,'--template=template0','tkd365_restored']);
        run('pg_restore',[...local,'--exit-on-error','-d','tkd365_restored',archive]);
        const after=snapshot('tkd365_restored');
        if(JSON.stringify(before)!==JSON.stringify(after)||Object.keys(before).length!==15)throw Error('Restored database snapshot mismatch');
        const verified=run('psql',['-X',...local,'-d','tkd365_restored','-v','ON_ERROR_STOP=1','-f',fileURLToPath(new URL('./phase26-restore-check.sql',import.meta.url))]);
        if(!verified.includes('PHASE26_RESTORE_PASSED:'))throw Error('Restoration verdict missing');
        console.log(verified.split('\n').filter(line=>line.includes('PHASE26_RESTORE_PASSED:')).join('\n'));
      }
    } finally {
      if(started||existsSync(join(data,'postmaster.pid')))run('pg_ctl',['-D',data,'-m','fast','-w','-t','15','stop']);
    }
  } finally {
    rmSync(dir,{recursive:true,force:true});
  }
}
