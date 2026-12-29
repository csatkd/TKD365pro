import {mkdirSync,mkdtempSync,readdirSync,existsSync,rmSync,writeFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {readCatalog} from './source-catalog.mjs';
import {baselineManifest,buildBaseline} from './baseline.mjs';

if(process.argv.length!==2||process.getuid?.()===0)throw Error('No arguments; non-root local fixture only');
const root=fileURLToPath(new URL('../../',import.meta.url));
const git=spawnSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8',timeout:10000});
const revision=git.stdout?.trim();
if(git.status!==0||!/^[a-f0-9]{40}$/.test(revision))throw Error('Exact repository revision required');
const catalog=await readCatalog(root,revision),baseline=buildBaseline(catalog,await baselineManifest());
const output=resolve(root,'quality-results/full');mkdirSync(output,{recursive:true});
const save=(name,value)=>writeFileSync(join(output,name),JSON.stringify(value,null,2)+'\n');
save('phase35-source-catalog.json',catalog.report);
const report={schema:1,revision,scope:'partial-structure-only-local-fixture',status:'not-validated',publication:'blocked',migrationApproval:'not-granted',productionAccess:0,historicalDataExecuted:0,
  selected:baseline.entries,counts:baseline.counts,tableNames:baseline.tableNames,
  exclusions:['all unlisted historical SQL','historical DML and DO blocks','legacy policies and grants','unreviewed RPCs and triggers','Supabase-managed Auth and Storage schemas','remaining application tables and later alterations'],
  securityModel:'deny-all-temporary; not application RBAC',liveSupabaseCompatibility:'not-tested'};
save('phase35-schema-rehearsal.json',report);
const installed='/usr/lib/postgresql';
const bin=(existsSync(installed)?readdirSync(installed):[]).filter(n=>/^\d+$/.test(n)&&Number(n)>=15).sort((a,b)=>Number(b)-Number(a)).map(v=>join(installed,v,'bin')).find(p=>['initdb','pg_ctl','psql','createdb'].every(x=>existsSync(join(p,x))));
if(!bin)throw Error('PostgreSQL >=15 binaries unavailable; no schema validation claimed');
const dir=mkdtempSync(join(tmpdir(),'tkd365-schema-')),data=join(dir,'data'),socket=join(dir,'socket');
const env={PATH:'/usr/bin:/bin',HOME:dir,LANG:'C',LC_ALL:'C',TZ:'UTC',PGCLIENTENCODING:'UTF8'};
let started=false;
const run=(exe,args,input)=>{
  const r=spawnSync(join(bin,exe),args,{env,input,encoding:'utf8',timeout:45000,maxBuffer:6*1024*1024});
  // No raw stderr, SQL, data, or paths from PostgreSQL in published reports.
  if(r.error||r.status!==0)throw Error('Local schema fixture command failed: '+exe+' ('+(r.error?.code??r.status)+')');
  return r.stdout.trim();
};
const local=['-h',socket,'-p','17654','-U','fixture_admin','-w'];
const query=(db,sql)=>run('psql',['-X',...local,'-d',db,'-qAt','-v','ON_ERROR_STOP=1'],sql);
const prelude=`
CREATE SCHEMA auth;
CREATE TABLE auth.users(id uuid PRIMARY KEY);
REVOKE ALL ON SCHEMA auth FROM PUBLIC,anon,authenticated,service_role;
CREATE SCHEMA tkd23_private;
REVOKE ALL ON SCHEMA tkd23_private FROM PUBLIC,anon,authenticated,service_role;
REVOKE CREATE ON SCHEMA public FROM PUBLIC,anon,authenticated,service_role;
ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
`;
const snapshotSql=`
SELECT jsonb_build_object(
 'tables',(SELECT jsonb_agg(jsonb_build_object('name',n.nspname||'.'||c.relname,'rls',c.relrowsecurity) ORDER BY n.nspname,c.relname) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('public','tkd23_private') AND c.relkind='r'),
 'columns',(SELECT jsonb_agg(jsonb_build_array(table_schema,table_name,column_name,ordinal_position,data_type,udt_schema,udt_name,is_nullable,column_default) ORDER BY table_schema,table_name,ordinal_position) FROM information_schema.columns WHERE table_schema IN ('public','tkd23_private')),
 'types',(SELECT jsonb_agg(jsonb_build_array(n.nspname,t.typname,e.enumlabel,e.enumsortorder) ORDER BY n.nspname,t.typname,e.enumsortorder) FROM pg_enum e JOIN pg_type t ON t.oid=e.enumtypid JOIN pg_namespace n ON n.oid=t.typnamespace WHERE n.nspname IN ('public','tkd23_private')),
 'constraints',(SELECT jsonb_agg(jsonb_build_array(n.nspname,c.relname,o.conname,o.contype,pg_get_constraintdef(o.oid)) ORDER BY n.nspname,c.relname,o.conname) FROM pg_constraint o JOIN pg_class c ON c.oid=o.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('public','tkd23_private')),
 'indexes',(SELECT jsonb_agg(jsonb_build_array(schemaname,tablename,indexname,indexdef) ORDER BY schemaname,tablename,indexname) FROM pg_indexes WHERE schemaname IN ('public','tkd23_private')),
 'functions',(SELECT jsonb_agg(jsonb_build_array(n.nspname,p.proname,pg_get_functiondef(p.oid),p.prosecdef) ORDER BY n.nspname,p.proname) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname IN ('public','tkd23_private')),
 'triggers',(SELECT jsonb_agg(jsonb_build_array(n.nspname,c.relname,t.tgname,pg_get_triggerdef(t.oid)) ORDER BY n.nspname,c.relname,t.tgname) FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('public','tkd23_private') AND NOT t.tgisinternal),
 'policies',(SELECT count(*) FROM pg_policies WHERE schemaname IN ('public','tkd23_private'))
)::text;
`;
try{
  mkdirSync(socket,{mode:0o700});
  if(!/^\/[A-Za-z0-9/_.-]+$/.test(dir))throw Error('Unsupported temporary path');
  run('initdb',['-D',data,'--username=fixture_admin','--auth-local=trust','--auth-host=reject','--no-locale','--encoding=UTF8']);
  run('pg_ctl',['-D',data,'-l',join(dir,'postgres.log'),'-o',"-F -h '' -k "+socket+" -p 17654",'-w','-t','20','start']);started=true;
  query('postgres','CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN;');
  const results=[];
  for(const db of ['tkd_schema_a','tkd_schema_b']){
    run('createdb',[...local,'--template=template0',db]);
    query(db,'BEGIN;\n'+prelude+baseline.sql+'\nCOMMIT;');
    const snapshot=JSON.parse(query(db,snapshotSql));
    if(JSON.stringify(snapshot.tables.map(t=>t.name).sort())!==JSON.stringify(baseline.tableNames)||snapshot.tables.some(t=>!t.rls)||snapshot.policies!==0||
      snapshot.functions.length!==baseline.counts.function||snapshot.functions.some(f=>f[3])||snapshot.triggers.length!==baseline.counts.trigger)throw Error('Catalog mismatch');
    const expectedIndexes=baseline.entries.filter(s=>s.kind==='index').map(s=>s.object);
    if(expectedIndexes.some(name=>!snapshot.indexes.some(i=>i[0]+'.'+i[2]===name)))throw Error('Missing approved index');
    if(new Set(snapshot.types.map(t=>t[0]+'.'+t[1])).size!==baseline.counts.type)throw Error('Missing approved type');
    const roles=['anon','authenticated','service_role'];
    const privileges=roles.flatMap(role=>baseline.tableNames.map(table=>"has_table_privilege('"+role+"','"+table+"','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')")).join(' OR ');
    if(query(db,'SELECT '+privileges+';')!=='f')throw Error('Unexpected table privilege');
    if(query(db,"SELECT has_schema_privilege('authenticated','tkd23_private','USAGE') OR has_function_privilege('authenticated','public.handle_updated_at()','EXECUTE');")!=='f')throw Error('Unexpected private schema or function privilege');
    for(const table of baseline.tableNames)if(query(db,'SELECT count(*) FROM '+table+';')!=='0')throw Error('Historical row found');
    // Synthetic, rollback-only negative probes: FK, enum, CHECK, RLS and trigger.
    const tests=query(db,`
BEGIN;
INSERT INTO auth.users(id) VALUES ('11111111-1111-4111-8111-111111111111');
INSERT INTO public.user_profiles(id,email) VALUES ('11111111-1111-4111-8111-111111111111','fixture@example.invalid');
UPDATE public.user_profiles SET updated_at='2000-01-01' WHERE id='11111111-1111-4111-8111-111111111111';
DO $test$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM public.user_profiles WHERE updated_at <> '2000-01-01'::timestamptz) THEN RAISE EXCEPTION 'trigger failed'; END IF;
 BEGIN INSERT INTO public.club_registration_documents(dossier_id,document_type,document_name) VALUES ('22222222-2222-4222-8222-222222222222','certificat','synthetic'); RAISE EXCEPTION 'FK accepted'; EXCEPTION WHEN foreign_key_violation THEN NULL; END;
 BEGIN INSERT INTO public.user_profiles(id,email,role) VALUES ('11111111-1111-4111-8111-111111111111','unknown@example.invalid','invalid-role'); RAISE EXCEPTION 'enum accepted'; EXCEPTION WHEN invalid_text_representation THEN NULL; END;
 BEGIN INSERT INTO tkd23_private.document_audit(operation) VALUES ('invalid-operation'); RAISE EXCEPTION 'check accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
END $test$;
-- Simulate legacy default grants inside a rollback; RLS must still refuse.
GRANT SELECT, INSERT ON public.user_profiles TO anon,authenticated;
SET ROLE anon;
DO $test$ BEGIN
 IF EXISTS (SELECT 1 FROM public.user_profiles) THEN RAISE EXCEPTION 'anonymous read'; END IF;
 BEGIN INSERT INTO public.user_profiles(id,email) VALUES ('33333333-3333-4333-8333-333333333333','denied@example.invalid'); RAISE EXCEPTION 'anonymous insert'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $test$;
RESET ROLE;
SET ROLE authenticated;
DO $test$ BEGIN
 IF EXISTS (SELECT 1 FROM public.user_profiles) THEN RAISE EXCEPTION 'authenticated read'; END IF;
 BEGIN INSERT INTO public.user_profiles(id,email) VALUES ('33333333-3333-4333-8333-333333333333','denied@example.invalid'); RAISE EXCEPTION 'authenticated insert'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $test$;
RESET ROLE;
ROLLBACK;
SELECT 'PHASE35_NEGATIVE_PROBES_PASSED';
`);
    if(tests!=='PHASE35_NEGATIVE_PROBES_PASSED'||query(db,'SELECT count(*) FROM public.user_profiles;')!=='0')throw Error('Synthetic negative probes failed');
    results.push({catalogSha256:createHash('sha256').update(JSON.stringify(snapshot)).digest('hex'),tables:snapshot.tables.length,columns:snapshot.columns.length,constraints:snapshot.constraints.length,indexes:snapshot.indexes.length,enumTypes:baseline.counts.type,functions:snapshot.functions.length,triggers:snapshot.triggers.length,allRlsEnabled:true,policies:snapshot.policies,apiRoleGrants:0,initialRows:0,negativeProbes:'passed'});
  }
  if(JSON.stringify(results[0])!==JSON.stringify(results[1]))throw Error('Independent catalog reconstruction differs');
  Object.assign(report,{status:'partial-baseline-reconstructed',results,repeatable:true,postgresVersion:Number(query('postgres','SHOW server_version_num;'))});
}finally{
  try{if(started||existsSync(join(data,'postmaster.pid')))run('pg_ctl',['-D',data,'-m','fast','-w','-t','15','stop']);}
  finally{rmSync(dir,{recursive:true,force:true});}
}
if(report.status!=='partial-baseline-reconstructed')throw Error('No validation verdict');
report.disposableClusterDestroyed=!existsSync(dir);
if(!report.disposableClusterDestroyed)throw Error('Fixture cleanup failed');
save('phase35-schema-rehearsal.json',report);
console.log('PHASE35_PARTIAL_SCHEMA_REHEARSAL_PASSED: '+JSON.stringify(report.results[0]));
