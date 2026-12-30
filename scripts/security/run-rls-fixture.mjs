import { mkdtempSync, mkdirSync, readdirSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';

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
  {file:'rls-fixture.sql', markers:['RLS_FIXTURE_PASSED:','PSS_ATOMIC_FIXTURE_PASSED:','PHASE26_TENANT_ISOLATION_PASSED:'],race:true},
  {file:'phase25-fixture.sql', markers:['PHASE23_FIXTURE_PASSED:','PHASE25_FIXTURE_PASSED:'],restore:true},
  {file:'phase26b-real-rls-fixture.sql', markers:['PHASE26B_SOURCE_DERIVED_REPRODUCED:']},
  {file:'phase26c-club-finance-fixture.sql', markers:['PHASE26C_FINANCE_RLS_PASSED:'],authorizationRace:true},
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
      if(fixture.race){
        // Twelve distinct PostgreSQL connections contend for the same exact
        // scoreboard version. Use only known fixture identifiers and local socket.
        const local=['-X','-w','-h',socket,'-p','17653','-U','fixture_admin','-d','postgres','-qAt','-v','ON_ERROR_STOP=1'];
        const id=(prefix,n)=>prefix+'-0000-0000-0000-'+String(n).padStart(12,'0');
        const competition=id('30000000',1),match=id('40000000',1);
        const scoreVersion=run('psql',[...local,'-c',"SELECT updated_at FROM public.tatami_sessions WHERE competition_id='"+competition+"'"]).trim();
        if(!/^\d{4}-\d{2}-\d{2} [0-9:.]+[+-][0-9:]+$/.test(scoreVersion))throw Error('Unexpected fixture score version');
        const actors=Array.from({length:12},(_,i)=>({actor:id('70000000',i+1),event:id('80000000',i+1),score:i+10}));
        run('psql',[...local,'-c',"INSERT INTO public.user_profiles VALUES "+actors.map(a=>"('"+a.actor+"','arbitre',true,false,false)").join(',')]);
        const statement=(a,score=a.score)=>"SET ROLE authenticated; SET fixture.pss_uid='"+a.actor+"'; SELECT public.tkd365_submit_pss_v2('"+a.event+"','"+competition+"',1,'"+match+"',1,'"+scoreVersion+"','manual',"+score+",3,0,0,60);";
        const invoke=a=>new Promise((resolve,reject)=>{
          const child=spawn(join(bin,'psql'),[...local,'-c',statement(a)],{env,stdio:['ignore','pipe','pipe']});
          let stdout='',stderr='';
          const timer=setTimeout(()=>child.kill('SIGKILL'),20000);
          child.stdout.on('data',c=>stdout+=c);child.stderr.on('data',c=>stderr+=c);
          child.on('error',error=>{clearTimeout(timer);reject(error);});
          child.on('close',code=>{clearTimeout(timer);if(code!==0){reject(Error('Concurrent fixture query failed: '+stderr.slice(-1000)));return;}try{resolve(JSON.parse(stdout.trim()));}catch(error){reject(error);}});
        });
        const settled=await Promise.allSettled(actors.map(invoke));
        if(settled.some(r=>r.status!=='fulfilled'))throw Error('Concurrent fixture SQL invocation failed');
        const outcomes=settled.map(r=>r.value);
        const applied=outcomes.filter(r=>r.outcome==='applied'),conflicts=outcomes.filter(r=>r.outcome==='conflict');
        if(applied.length!==1||conflicts.length!==11)throw Error('Score race accepted more or fewer than one write');
        const winner=actors.find(a=>a.event===applied[0].feed_id);
        if(!winner)throw Error('Race winner not identified');
        const replay=JSON.parse(run('psql',[...local,'-c',statement(winner)]).trim());
        if(replay.outcome!=='replayed')throw Error('Race winner did not replay');
        const change=JSON.parse(run('psql',[...local,'-c',statement(winner,winner.score+1)]).trim());
        if(change.outcome!=='conflict')throw Error('Modified replay accepted');
        const final=JSON.parse(run('psql',[...local,'-c',"SELECT jsonb_build_object('events',(SELECT count(*) FROM public.pss_data_feeds),'score',(SELECT red_score FROM public.tatami_sessions WHERE competition_id='"+competition+"'),'other',(SELECT red_score FROM public.tatami_sessions WHERE competition_id='"+id('30000000',2)+"'))"]).trim());
        if(final.events!==3||final.score!==winner.score||final.other!==0)throw Error('Race journal or scoreboard inconsistent');
        console.log('PHASE27_PSS_RACE_PASSED: 12 actors, 1 committed, 11 conflicts, safe replay, untouched other competition');
      }
      if(fixture.authorizationRace){
        // Prove the authorizing super-admin row is locked by BOTH RPCs:
        // a concurrent demotion must wait until the grant/revoke transaction commits.
        const local=['-X','-w','-h',socket,'-p','17653','-U','fixture_admin','-d','postgres','-qAt','-v','ON_ERROR_STOP=1'];
        const actor='20000000-0000-0000-0000-000000000001';
        const target='20000000-0000-0000-0000-000000000006';
        const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
        const launch=sql=>{
          const child=spawn(join(bin,'psql'),[...local,'-c',sql],{env,stdio:['ignore','pipe','pipe']});
          let stdout='',stderr='';
          child.stdout.on('data',c=>stdout+=c);child.stderr.on('data',c=>stderr+=c);
          const done=new Promise((resolve,reject)=>child.on('close',code=>{
            if(code!==0)reject(Error('Phase 26C concurrent SQL failed: '+stderr.slice(-1500)));
            else resolve(stdout.trim());
          }));
          return {child,done};
        };
        const waitFor=async(sql,label)=>{
          for(let n=0;n<80;n++){
            if(run('psql',[...local,'-c',sql]).trim()==='1')return true;
            await pause(50);
          }
          throw Error('Timed out waiting for '+label);
        };
        const assertActorLock=async(kind,rpc)=>{
          const appA='phase26c_'+kind+'_rpc';
          const appB='phase26c_'+kind+'_demotion';
          const a=launch("SET application_name='"+appA+"'; BEGIN; SET ROLE authenticated; SELECT set_config('request.jwt.claim.sub','"+actor+"',false); SELECT public."+rpc+"('"+target+"','concurrent actor-lock fixture'); SELECT pg_sleep(3); COMMIT;");
          let b=null;
          try{
            await waitFor("SELECT 1 FROM pg_stat_activity WHERE application_name='"+appA+"' AND query LIKE '%pg_sleep%' AND state='active' LIMIT 1",appA+' transaction pause');
            b=launch("SET application_name='"+appB+"'; UPDATE public.user_profiles SET is_active=false WHERE id='"+actor+"';");
            await waitFor("SELECT 1 FROM pg_stat_activity WHERE application_name='"+appB+"' AND wait_event_type='Lock' LIMIT 1",appB+' row-lock wait');
            await Promise.all([a.done,b.done]);
            run('psql',[...local,'-c',"UPDATE public.user_profiles SET is_active=true WHERE id='"+actor+"';"]);
          }catch(error){
            a.child.kill('SIGKILL');
            if(b)b.child.kill('SIGKILL');
            throw error;
          }
        };
        await assertActorLock('grant','grant_club_finance_permission');
        await assertActorLock('revoke','revoke_club_finance_permission');
        const final=run('psql',[...local,'-c',"SELECT count(*) FROM private.club_finance_permission_events WHERE user_id='"+target+"' AND actor_id='"+actor+"' AND event_type IN ('granted','revoked')"]);
        if(Number(final.trim())<2)throw Error('Concurrent grant/revoke audit events missing');
        console.log('PHASE26C_ACTOR_LOCK_RACE_PASSED: grant and revoke both serialize concurrent super-admin demotion');
      }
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
