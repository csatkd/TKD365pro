import {mkdirSync,mkdtempSync,readdirSync,existsSync,rmSync,readFileSync,writeFileSync} from 'node:fs';
import {spawn,spawnSync,execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {readCatalog} from './source-catalog.mjs';
import {extensionManifest,buildBusinessStructure} from './phase36-build.mjs';
import {collectContracts,compareContracts} from './phase36-contracts.mjs';
import {buildPhase37,reconcileContracts,verifyPssContract} from './phase37-reconciliation.mjs';
import {buildPhase372,criticalLedger,verifyDocumentSignatures} from './phase372-critical.mjs';
import {buildPhase373} from './phase373-scoring.mjs';
import {buildPhase374} from './phase374-officials.mjs';
import {buildPhase38} from './phase38-structure.mjs';
import {verifyPhase381} from './phase381-provenance.mjs';
import {verifyPhase386} from './phase386-provenance.mjs';
import {verifyPhase385} from './phase385-provenance.mjs';
import {verifyPhase384} from './phase384-provenance.mjs';
import {verifyPhase383} from './phase383-provenance.mjs';
import {buildG44,g44Tables} from './phase393a-g44-structure.mjs';
import {runG451308} from './g451308-postgrest-smoke.mjs';
import {buildG45,g45Sources} from './phase393a-g45-structure.mjs';
if(process.argv.length!==2||process.getuid?.()===0)throw Error('Non-root local fixture only; no arguments');
const root=fileURLToPath(new URL('../../',import.meta.url));
const revision=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
if(!/^[a-f0-9]{40}$/.test(revision))throw Error('Revision required');
const catalog=await readCatalog(root,revision),built=await buildBusinessStructure(catalog,await extensionManifest());
const output=resolve(root,'quality-results/full');mkdirSync(output,{recursive:true});
const save=(n,v)=>writeFileSync(join(output,n),JSON.stringify(v,null,2)+'\n');
const report={schema:1,revision,scope:'partial-business-local-fixture',status:'not-validated',publication:'blocked',migrationApproval:'not-granted',productionAccess:0,historicalDataExecuted:0,addedTables:built.addedTables,totalTables:built.tableNames.length,extensionEntries:built.extensionEntries,extractedEnums:built.extractedEnums};
save('phase36-business-rehearsal.json',report);
const installed='/usr/lib/postgresql';
const bin=(existsSync(installed)?readdirSync(installed):[]).filter(n=>/^\d+$/.test(n)&&Number(n)>=15).sort((a,b)=>Number(b)-Number(a)).map(v=>join(installed,v,'bin')).find(p=>['initdb','pg_ctl','psql'].every(x=>existsSync(join(p,x))));
if(!bin)throw Error('PostgreSQL binaries unavailable');
const dir=mkdtempSync(join(tmpdir(),'tkd365-business-')),data=join(dir,'data'),socket=join(dir,'socket');
const env={PATH:'/usr/bin:/bin',HOME:dir,LANG:'C',LC_ALL:'C',TZ:'UTC',PGCLIENTENCODING:'UTF8'};
// A new security-critical contract must be absent until the phase383 SQL is loaded.
const pendingPhase383Only=ledger=>ledger.critical.remaining===1&&JSON.stringify(ledger.objects.filter(o=>o.priority==='P0'&&o.disposition!=='structure-present').map(o=>o.name))===JSON.stringify(['rpc:phase383_slot_score_locked']);
let stage='initialization',started=false,phase37Summary,phase372Summary,phase373Summary,phase374Summary,phase375Summary,phase376Summary,phase38Summary,phase381Summary,phase382Summary,phase383Summary,phase384Summary,phase385Summary,phase386Summary,phase387Summary,phase388Summary,phase389Summary,phase39Summary,phase391Summary,phase392Summary;
const run=(exe,args,input)=>{
 const r=spawnSync(join(bin,exe),args,{env,input,encoding:'utf8',timeout:60000,maxBuffer:10*1024*1024});
 if(r.error||r.status!==0){
   const diagnostic=exe==='psql'?(r.stderr.match(/ERROR:\s*[^\n]+/)?.[0]??'SQL error').slice(0,240):'process failed';
   throw Error(stage+': '+exe+' '+diagnostic+' statement='+String(input??'').slice(-500).replace(/\\s+/g,' '));
 }return r.stdout.trim();
};
const query=sql=>run('psql',['-X','-h',socket,'-p','17655','-U','fixture_admin','-w','-d','postgres','-qAt','-v','ON_ERROR_STOP=1','-v','VERBOSITY=terse'],sql);
const fixture=name=>readFileSync(new URL(name,import.meta.url),'utf8');
try{
 mkdirSync(socket,{mode:0o700});if(!/^\/[A-Za-z0-9/_.-]+$/.test(dir))throw Error('Temporary path refused');
 run('initdb',['-D',data,'--username=fixture_admin','--auth-local=trust','--auth-host=reject','--no-locale','--encoding=UTF8']);
 run('pg_ctl',['-D',data,'-l',join(dir,'postgres.log'),'-o',"-F -h '' -k "+socket+" -p 17655",'-w','-t','20','start']);started=true;
 stage='base-reconstruction';
 query(`BEGIN;
 CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN;
 CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY);
 REVOKE ALL ON SCHEMA auth FROM PUBLIC,anon,authenticated,service_role;
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('fixture.uid',true),'')::uuid $$;
 REVOKE ALL ON FUNCTION auth.uid() FROM PUBLIC;
 GRANT USAGE ON SCHEMA auth TO anon,authenticated;
 GRANT EXECUTE ON FUNCTION auth.uid() TO anon,authenticated;
 CREATE SCHEMA tkd23_private;
 REVOKE ALL ON SCHEMA tkd23_private FROM PUBLIC,anon,authenticated,service_role;
 REVOKE CREATE ON SCHEMA public FROM PUBLIC,anon,authenticated,service_role;
 ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
 `+built.sql+'\nCOMMIT;');
 stage='authorization';query('BEGIN;\n'+fixture('./phase36-authorization.sql')+'\nCOMMIT;');
 stage='invoker-rpc';query(fixture('../../docs/sql/phase12-pss-atomic-proposal.sql'));
 stage='catalog';
 const readMetadata=()=>JSON.parse(query(`SELECT jsonb_build_object(
 'tables',(SELECT jsonb_object_agg(t.name,t.cols) FROM (SELECT table_name name,jsonb_agg(column_name ORDER BY ordinal_position) cols FROM information_schema.columns WHERE table_schema='public' GROUP BY table_name)t),
 'rpcs',(SELECT jsonb_agg(DISTINCT p.proname) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public'),
 'tableCount',(SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('public','tkd23_private') AND c.relkind='r'),
 'rls',(SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('public','tkd23_private') AND c.relkind='r' AND c.relrowsecurity),
 'columns',(SELECT count(*) FROM information_schema.columns WHERE table_schema IN ('public','tkd23_private')),
 'constraints',(SELECT count(*) FROM pg_constraint o JOIN pg_class c ON c.oid=o.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('public','tkd23_private')),
 'enums',(SELECT count(*) FROM pg_type t JOIN pg_namespace n ON n.oid=t.typnamespace WHERE n.nspname='public' AND t.typtype='e'),
 'policies',(SELECT count(*) FROM pg_policies WHERE schemaname='public'),
 'pssSourceType',(SELECT udt_name FROM information_schema.columns WHERE table_schema='public' AND table_name='pss_data_feeds' AND column_name='pss_source')
 )::text;`));
 const metadata=readMetadata();
 if(metadata.tableCount!==built.tableNames.length||metadata.rls!==metadata.tableCount||metadata.enums!==built.enumCount||metadata.pssSourceType!=='pss_source')throw Error('Actual schema catalog mismatch');
 const opened=new Set(['public.user_profiles','public.competition_athlete_registrations','public.athlete_weigh_ins','public.competition_workflow_states','public.competition_brackets','public.tatami_match_slots','public.tatami_sessions','public.pss_data_feeds','public.competition_final_results']);
 for(const table of built.tableNames){
   if(query('SELECT count(*) FROM '+table+';')!=='0')throw Error('Unexpected historical data');
   if(!opened.has(table)&&query("SELECT has_table_privilege('authenticated','"+table+"','SELECT,INSERT,UPDATE,DELETE') OR has_any_column_privilege('authenticated','"+table+"','SELECT,INSERT,UPDATE,REFERENCES') OR has_any_column_privilege('anon','"+table+"','SELECT,INSERT,UPDATE,REFERENCES');")!=='f')throw Error('Unexpected privilege outside scoped subset');
 }
 stage='business-probes';
 if(query(fixture('./phase36-business-probes.sql'))!=='PHASE36_BUSINESS_PROBES_PASSED')throw Error('Business probes not confirmed');
 for(const table of built.tableNames)if(query('SELECT count(*) FROM '+table+';')!=='0')throw Error('Synthetic data not rolled back');
 stage='contract-inventory';
 const ts=createRequire(new URL('../package.json',import.meta.url))('typescript');
 const staticContracts=collectContracts(ts,root,revision);
 const contracts=compareContracts(staticContracts,metadata);
 // The current PSS endpoint uses these columns; absence is a blocking regression.
 const critical={tatami_sessions:['id','competition_id','tatami_number','current_match_id','round_number','updated_at','red_score','blue_score','red_gam_jeom','blue_gam_jeom','time_remaining_secs','tatami_status'],pss_data_feeds:['id','competition_id','tatami_number','match_id','round_number','pss_source','raw_payload','red_score','blue_score','red_gam_jeom','blue_gam_jeom','time_remaining_secs','is_active']};
 for(const [table,cols] of Object.entries(critical))if(cols.some(c=>!metadata.tables[table]?.includes(c)))throw Error('Critical PSS contract missing');
 if(!metadata.rpcs.includes('tkd365_submit_pss_v2')||contracts.sites<100||!contracts.missingObjects.length)throw Error('Contract scan incomplete');
 save('phase36-contract-gap-report.json',{revision,...contracts,criticalPssColumns:25,publication:'blocked'});
 Object.assign(report,{status:'partial-business-reconstructed',tableCount:metadata.tableCount,columns:metadata.columns,constraints:metadata.constraints,enumTypes:metadata.enums,rlsTables:metadata.rls,policies:metadata.policies,openedTables:opened.size,authenticatedIdentities:9,anonymousProbes:'passed',atomicPssEnum:'passed',crossCompetitionScope:'passed',closureAndPublication:'passed',syntheticRollback:'passed',contractSites:contracts.sites,matchingSites:contracts.matchingSites,matchedTables:contracts.matchedTables.length,matchedRpcs:contracts.matchedRpcs.length,missingObjects:contracts.missingObjects.length,missingColumns:contracts.missingColumns.length});
 stage='phase37-structure';
 const phase37=await buildPhase37(catalog);
 query('BEGIN;\n'+phase37.sql+'\nCOMMIT;');
 // Correct the fixture-only historical country default; not a live migration.
 query("ALTER TABLE public.competition_public_entries ALTER COLUMN athlete_nationality SET DEFAULT 'CIV';");
 stage='phase37-lockdown';
 for(const table of phase37.addedTables){
  if(query('SELECT count(*) FROM '+table+';')!=='0')throw Error('Historical data present');
  if(query("SELECT bool_or(has_table_privilege(r,'"+table+"','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') OR has_any_column_privilege(r,'"+table+"','SELECT,INSERT,UPDATE,REFERENCES')) FROM unnest(ARRAY['anon','authenticated','service_role']) r;")!=='f')throw Error('New relation accessible');
 }
 stage='phase37-rpc';
 query('BEGIN;\n'+fixture('./phase37-pss-authorization.sql')+'\nCOMMIT;');
 const principal=query("SELECT (NOT rolcanlogin AND NOT rolsuper AND NOT rolbypassrls AND NOT rolinherit AND NOT pg_has_role('authenticated',oid,'MEMBER') AND NOT pg_has_role('anon',oid,'MEMBER') AND NOT pg_has_role('service_role',oid,'MEMBER')) FROM pg_roles WHERE rolname='tkd37_pss_executor';");
 if(principal!=='t')throw Error('Unsafe execution principal');
 const probeMarker=" IF public.tkd365_submit_pss_v2(e,c,1,m,1,initial,'manual',4,5,0,1,100)";
 const previousProbes=fixture('./phase36-business-probes.sql');
 if(!previousProbes.includes(probeMarker))throw Error('Probe insertion point missing');
 if(query(previousProbes.replace(probeMarker,fixture('./phase37-pss-probes.sql')+probeMarker))!=='PHASE36_BUSINESS_PROBES_PASSED')throw Error('Hardened PSS probes failed');
 for(const table of phase37.tableNames)if(query('SELECT count(*) FROM '+table+';')!=='0')throw Error('Synthetic data not rolled back');
 stage='phase37-contracts';
 const expandedMetadata=readMetadata();
 if(expandedMetadata.tableCount!==phase37.tableNames.length||expandedMetadata.rls!==expandedMetadata.tableCount||expandedMetadata.enums!==phase37.enumCount)throw Error('Expanded catalog mismatch');
 const ledger=reconcileContracts(staticContracts,metadata,expandedMetadata,catalog);
 if(ledger.resolvedObjects<20||ledger.resolvedOriginalColumns<1||ledger.current.matchingSites<=ledger.baseline.matchingSites)throw Error('Contract coverage regression');
 save('phase37-contract-ledger.json',{revision,...ledger});
 const pssContract=verifyPssContract(staticContracts,JSON.parse(query("SELECT to_json(proargnames)::text FROM pg_proc WHERE oid='public.tkd365_submit_pss_v2(uuid,uuid,integer,uuid,integer,timestamptz,text,integer,integer,integer,integer,integer)'::regprocedure;")));
 save('phase37-pss-contract.json',{revision,...pssContract,publication:'blocked'});
 phase37Summary={schema:1,revision,scope:'expanded-local-fixture-only',publication:'blocked',productionAccess:0,historicalDataExecuted:0,addedTables:phase37.addedTables.length,tableCount:expandedMetadata.tableCount,columns:expandedMetadata.columns,rlsTables:expandedMetadata.rls,enums:expandedMetadata.enums,entries:phase37.entries,baseline:ledger.baseline,current:ledger.current,resolvedObjects:ledger.resolvedObjects,resolvedOriginalColumns:ledger.resolvedOriginalColumns,newlyVisibleColumns:ledger.newlyVisibleColumns.length,atomicRpc:'passed',directWritesDenied:'passed',legacyDirectWriteCompatibility:'not-validated'};

 stage='phase372-structure';
 const phase372=await buildPhase372(catalog);
 query('BEGIN;\n'+phase372.sql+'\nCOMMIT;');
 stage='phase372-lockdown';
 for(const table of phase372.addedTables){
  if(query('SELECT count(*) FROM '+table+';')!=='0')throw Error('Historical data present');
  if(query("SELECT bool_or(has_table_privilege(r,'"+table+"','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') OR has_any_column_privilege(r,'"+table+"','SELECT,INSERT,UPDATE,REFERENCES')) FROM unnest(ARRAY['anon','authenticated','service_role']) r;")!=='f')throw Error('New relation accessible');
 }
 stage='phase372-document-rpc';
 query('BEGIN;\n'+fixture('./phase372-doc-storage.sql')+'\n'+phase372.rpcSql+'\n'+fixture('./phase372-doc-grants.sql')+'\nCOMMIT;');
 const docMarker='SET ROLE authenticated;\nDO $test$';
 if(!previousProbes.includes(docMarker))throw Error('Document probe insertion point missing');
 const phase372Probes=previousProbes.replace(docMarker,()=>fixture('./phase372-doc-probes.sql')+'\n'+docMarker).replace(probeMarker,()=>fixture('./phase37-pss-probes.sql')+probeMarker);
 if(query(phase372Probes)!=='PHASE36_BUSINESS_PROBES_PASSED')throw Error('Integrated document and PSS probes failed');
 for(const table of phase372.tableNames)if(query('SELECT count(*) FROM '+table+';')!=='0')throw Error('Synthetic data not rolled back');
 if(query('SELECT count(*) FROM storage.objects;')!=='0')throw Error('Synthetic storage not rolled back');
 stage='phase372-contracts';
 const finalMetadata=readMetadata();
 if(finalMetadata.tableCount!==phase372.tableNames.length||finalMetadata.rls!==finalMetadata.tableCount||finalMetadata.enums!==phase372.enumCount)throw Error('Critical catalog mismatch');
 const criticalReport=criticalLedger(staticContracts,expandedMetadata,finalMetadata,catalog);
 if(criticalReport.critical.resolved<40||criticalReport.critical.columnsResolved<10||criticalReport.current.matchingSites<=criticalReport.baseline.matchingSites)throw Error('Critical contract coverage regression');
 const signatures=JSON.parse(query("SELECT jsonb_object_agg(proname,proargnames)::text FROM pg_proc WHERE oid IN ('public.phase23_request_document_access(text,text,boolean)'::regprocedure,'public.phase23_document_audit(integer)'::regprocedure);"));
 const documentContracts=verifyDocumentSignatures(staticContracts,signatures);
 save('phase372-contract-ledger.json',{revision,...criticalReport});
 save('phase372-rpc-contracts.json',{revision,documentContracts,pssContract,publication:'blocked'});
 phase372Summary={schema:1,revision,scope:'critical-local-fixture-only',publication:'blocked',productionAccess:0,historicalDataExecuted:0,addedTables:phase372.addedTables.length,tableCount:finalMetadata.tableCount,columns:finalMetadata.columns,rlsTables:finalMetadata.rls,enums:finalMetadata.enums,entries:phase372.entries,baseline:criticalReport.baseline,current:criticalReport.current,critical:criticalReport.critical,resolvedObjects:criticalReport.resolvedObjects,resolvedOriginalColumns:criticalReport.resolvedOriginalColumns,newlyVisibleColumns:criticalReport.newlyVisibleColumns.length,documentRpcSignatures:documentContracts.length,legacyPssMutationSites:pssContract.legacyMutations.length,documentAuthorization:'passed',pssAtomicAndDirectDenial:'passed',storage:'synthetic-metadata-only'};


 stage='phase373-structure';
 const phase373=await buildPhase373(catalog);
 query('BEGIN;\n'+phase373.sql+'\n'+phase373.rpcSql+'\n'+
  'GRANT EXECUTE ON FUNCTION public.save_casse_round_scores(uuid,uuid,integer,jsonb,boolean),public.save_poomsae_judge_panel(uuid,text,integer,jsonb),public.save_poomsae_judge_panel(uuid,text,jsonb) TO authenticated;\nCOMMIT;');
 stage='phase373-privileges';
 for(const relation of [...phase373.addedTables,...phase373.views,'public.casse_judge_scores','public.casse_round_aggregates','public.poomsae_judge_assignments','public.referee_assignments']){
  if(query("SELECT bool_or(has_table_privilege(r,'"+relation+"','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') OR has_any_column_privilege(r,'"+relation+"','SELECT,INSERT,UPDATE,REFERENCES')) FROM unnest(ARRAY['anon','authenticated','service_role']) r;")!=='f')throw Error('Phase373 relation unexpectedly accessible');
 }
 for(const view of phase373.views)if(query("SELECT reloptions @> ARRAY['security_invoker=true'] FROM pg_class WHERE oid='"+view+"'::regclass;")!=='t')throw Error('Unsafe view');
 for(const signature of ['save_casse_round_scores(uuid,uuid,integer,jsonb,boolean)','save_poomsae_judge_panel(uuid,text,integer,jsonb)','save_poomsae_judge_panel(uuid,text,jsonb)']){
  if(query("SELECT has_function_privilege('authenticated','public."+signature+"','EXECUTE') AND NOT has_function_privilege('anon','public."+signature+"','EXECUTE') AND NOT has_function_privilege('service_role','public."+signature+"','EXECUTE');")!=='t')throw Error('Unsafe RPC grant');
 }
 stage='phase373-scoring-probes';
 if(query(fixture('./phase373-scoring-probes.sql'))!=='PHASE373_SCORING_PROBES_PASSED')throw Error('Scoring probes failed');
 for(const table of phase373.tableNames)if(query('SELECT count(*) FROM '+table+';')!=='0')throw Error('Synthetic data not rolled back');
 stage='phase373-contracts';
 const scoreMetadata=readMetadata();
 if(scoreMetadata.tableCount!==phase373.tableNames.length||scoreMetadata.rls!==scoreMetadata.tableCount||scoreMetadata.enums!==phase373.enumCount)throw Error('Scoring catalog mismatch');
 const scoreLedger=criticalLedger(staticContracts,finalMetadata,scoreMetadata,catalog);
 if(scoreLedger.resolvedObjects<6||scoreLedger.critical.columnsResolved<10||scoreLedger.current.matchingSites<=scoreLedger.baseline.matchingSites)throw Error('Phase373 coverage regression');
 save('phase373-contract-ledger.json',{revision,...scoreLedger});
 phase373Summary={schema:1,revision,scope:'local-scoring-fixture-only',publication:'blocked',productionAccess:0,historicalDataExecuted:0,tableCount:scoreMetadata.tableCount,rlsTables:scoreMetadata.rls,columns:scoreMetadata.columns,enums:scoreMetadata.enums,views:phase373.views.length,baseline:scoreLedger.baseline,current:scoreLedger.current,critical:scoreLedger.critical,resolvedObjects:scoreLedger.resolvedObjects,resolvedOriginalColumns:scoreLedger.resolvedOriginalColumns,newlyVisibleColumns:scoreLedger.newlyVisibleColumns.length,casseScoring:'passed',poomsaePanel:'passed',sensitiveViews:'locked'};


 stage='phase374-structure';
 const phase374=await buildPhase374(catalog);
 query('BEGIN;\n'+phase374.sql+'\n'+phase374.rpcSql+'\n'+
  'ALTER FUNCTION public.recompute_exam_round_aggregate(uuid,uuid,integer) SET search_path=pg_catalog,public,pg_temp;\n'+
  'REVOKE ALL ON FUNCTION public.recompute_exam_round_aggregate(uuid,uuid,integer),public.ap_promote_one_club_activity_waitlisted(uuid) FROM PUBLIC,anon,authenticated,service_role;\n'+
  'GRANT EXECUTE ON FUNCTION public.save_exam_candidate_round_scores(uuid,uuid,integer,jsonb,jsonb),public.cancel_club_event_registration(uuid) TO authenticated;\n'+
  'GRANT EXECUTE ON FUNCTION public.get_my_public_club_activity_registrations(uuid[]) TO anon,authenticated;\nCOMMIT;');
 stage='phase374-official-policies';
 query(fixture('./phase374-official-probes.sql'));
 query(fixture('../../supabase/fixes/20261228_phase374_official_assignment_scope.sql'));
 if(query("SELECT count(*) FROM pg_policies WHERE schemaname='public' AND policyname LIKE 'phase374_%_cap' AND permissive='RESTRICTIVE';")!=='8')throw Error('Restrictive policy count mismatch');
 for(const relation of ['public.referee_assignments','public.judge_assignments']){
  if(query("SELECT has_table_privilege('anon','"+relation+"','SELECT,INSERT,UPDATE,DELETE') OR has_table_privilege('service_role','"+relation+"','SELECT,INSERT,UPDATE,DELETE')")!=='f')throw Error('Unexpected assignment privilege');
 }
 for(const signature of ['recompute_exam_round_aggregate(uuid,uuid,integer)','ap_promote_one_club_activity_waitlisted(uuid)']){
  if(query("SELECT bool_or(has_function_privilege(r,'public."+signature+"','EXECUTE')) FROM unnest(ARRAY['anon','authenticated','service_role']) r;")!=='f')throw Error('Internal mutation callable');
 }
 stage='phase374-business-probes';
 if(query(fixture('./phase374-business-probes.sql'))!=='PHASE374_BUSINESS_PROBES_PASSED')throw Error('Official, grade and registration probes failed');
 for(const table of phase374.tableNames)if(query('SELECT count(*) FROM '+table+';')!=='0')throw Error('Synthetic data not rolled back');
 stage='phase374-contracts';
 const officialMetadata=readMetadata();
 if(officialMetadata.tableCount!==phase374.tableNames.length||officialMetadata.rls!==officialMetadata.tableCount||officialMetadata.enums!==phase374.enumCount)throw Error('Official catalog mismatch');
 const officialLedger=criticalLedger(staticContracts,scoreMetadata,officialMetadata,catalog);
 if(officialLedger.critical.resolved<3||officialLedger.critical.columnsResolved<6||!officialMetadata.tables.event_registrations?.includes('athlete_email')||officialLedger.current.matchingSites<=officialLedger.baseline.matchingSites)throw Error('Phase374 coverage regression');
 save('phase374-contract-ledger.json',{revision,...officialLedger});
 phase374Summary={schema:1,revision,scope:'local-official-grade-registration-fixture-only',publication:'blocked',productionAccess:0,historicalDataExecuted:0,tableCount:officialMetadata.tableCount,rlsTables:officialMetadata.rls,columns:officialMetadata.columns,enums:officialMetadata.enums,baseline:officialLedger.baseline,current:officialLedger.current,critical:officialLedger.critical,resolvedObjects:officialLedger.resolvedObjects,resolvedOriginalColumns:officialLedger.resolvedOriginalColumns,newlyVisibleColumns:officialLedger.newlyVisibleColumns.length,officialRls:'passed-with-simulated-permissive-legacy-policy',gradeScoring:'passed',registrationCancellation:'passed',publicRegistrationScope:'passed'};


 stage='phase375-notifications';
 query(fixture('../../supabase/fixes/20261228_phase375_notifications.sql'));
 stage='phase375-archive';
 query(fixture('../../supabase/fixes/20261228_phase375_score_conflict_archive.sql'));
 stage='phase375-lockdown';
 if(query("SELECT bool_or(has_table_privilege(r,'public.phase375_notification_receipts','SELECT,INSERT,UPDATE,DELETE')) FROM unnest(ARRAY['anon','authenticated','service_role']) r;")!=='f')throw Error('Receipt relation exposed');
 if(query("SELECT bool_or(has_table_privilege(r,'public.live_score_conflict_archive_audit','INSERT,UPDATE,DELETE')) FROM unnest(ARRAY['anon','authenticated','service_role']) r;")!=='f')throw Error('Archive mutation exposed');
 stage='phase375-business-probes';
 if(query(fixture('./phase375-notification-archive-probes.sql'))!=='PHASE375_NOTIFICATION_ARCHIVE_PROBES_PASSED')throw Error('Notification and archive probes failed');
 for(const table of [...phase374.tableNames,'public.phase375_notification_receipts','public.live_score_conflict_archive_audit'])if(query('SELECT count(*) FROM '+table+';')!=='0')throw Error('Synthetic data not rolled back');
 stage='phase375-contracts';
 const noticeMetadata=readMetadata();
 if(noticeMetadata.tableCount!==officialMetadata.tableCount+2||noticeMetadata.rls!==noticeMetadata.tableCount||noticeMetadata.enums!==officialMetadata.enums)throw Error('Phase375 catalog mismatch');
 const noticeLedger=criticalLedger(staticContracts,officialMetadata,noticeMetadata,catalog);
 if(noticeLedger.critical.resolved<4||noticeLedger.current.matchingSites<=noticeLedger.baseline.matchingSites)throw Error('Phase375 coverage regression');
 save('phase375-contract-ledger.json',{revision,...noticeLedger});
 phase375Summary={schema:1,revision,scope:'local-notification-archive-fixture',publication:'blocked',productionAccess:0,historicalDataExecuted:0,tableCount:noticeMetadata.tableCount,rlsTables:noticeMetadata.rls,columns:noticeMetadata.columns,enums:noticeMetadata.enums,baseline:noticeLedger.baseline,current:noticeLedger.current,critical:noticeLedger.critical,resolvedObjects:noticeLedger.resolvedObjects,resolvedOriginalColumns:noticeLedger.resolvedOriginalColumns,newlyVisibleColumns:noticeLedger.newlyVisibleColumns.length,notificationAuthority:'passed',notificationIdempotency:'passed',archiveScopeAndReplay:'passed',officialScoreUnchanged:'passed'};


 stage='phase376-candidate';
 query(fixture('../../supabase/fixes/20261228_phase376_event_automation.sql'));
 stage='phase376-private-claims';
 if(query("SELECT bool_or(has_table_privilege(r,'public.phase376_email_claims','SELECT,INSERT,UPDATE,DELETE')) FROM unnest(ARRAY['anon','authenticated','service_role']) r;")!=='f')throw Error('Email claims exposed');
 stage='phase376-business-probes';
 if(query(fixture('./phase376-automation-probes.sql'))!=='PHASE376_AUTOMATION_PROBES_PASSED')throw Error('Automation probes failed');
 for(const table of ['public.phase376_email_claims','public.expiry_notification_logs','public.tkd_events'])if(query('SELECT count(*) FROM '+table+';')!=='0')throw Error('Synthetic data not rolled back');
 stage='phase376-contracts';
 const automationMetadata=readMetadata(), automationLedger=criticalLedger(staticContracts,noticeMetadata,automationMetadata,catalog);
 if(automationMetadata.rls!==automationMetadata.tableCount||!pendingPhase383Only(automationLedger)||automationLedger.critical.columnsBefore!==automationLedger.critical.columnsResolved||automationLedger.critical.newlyVisibleColumns!==0||automationLedger.current.matchingSites<=automationLedger.baseline.matchingSites)throw Error('Phase376 closure or contract coverage regression');
 save('phase376-contract-ledger.json',{revision,...automationLedger});
 phase376Summary={schema:1,revision,scope:'local-automation-fixture',publication:'blocked',productionAccess:0,historicalDataExecuted:0,tableCount:automationMetadata.tableCount,rlsTables:automationMetadata.rls,columns:automationMetadata.columns,enums:automationMetadata.enums,baseline:automationLedger.baseline,current:automationLedger.current,critical:automationLedger.critical,resolvedObjects:automationLedger.resolvedObjects,resolvedOriginalColumns:automationLedger.resolvedOriginalColumns,newlyVisibleColumns:automationLedger.newlyVisibleColumns.length,workflowScope:'passed',eventSchedule:'passed',deliveryClaim:'passed',uncertainReplayDenied:'passed'};


 stage='phase38-provenance';
 const tournament=await buildPhase38(catalog);
 query('BEGIN;\n'+tournament.sql+'\nCOMMIT;');
 stage='phase38-lockdown';
 for(const t of tournament.addedTables)if(query("SELECT bool_or(has_table_privilege(r,'"+t+"','SELECT,INSERT,UPDATE,DELETE') OR has_any_column_privilege(r,'"+t+"','SELECT,INSERT,UPDATE,REFERENCES')) FROM unnest(ARRAY['anon','authenticated','service_role']) r;")!=='f')throw Error('New structural table access exposed');
 if(query("SELECT count(*) FROM pg_constraint WHERE conrelid='public.event_checkins'::regclass AND conname='event_checkins_holder_role_check' AND contype='c';")!=='1')throw Error('Event check-in role constraint absent');
 stage='phase38-attendance';
 query(fixture('../../supabase/fixes/20261228_phase38_attendance_sync.sql'));
 if(query("SELECT bool_or(has_table_privilege(r,'public.phase38_attendance_receipts','SELECT,INSERT,UPDATE,DELETE')) FROM unnest(ARRAY['anon','authenticated','service_role']) r;")!=='f')throw Error('Attendance receipt exposed');
 stage='phase38-business-probes';
 if(query(fixture('./phase38-attendance-probes.sql'))!=='PHASE38_ATTENDANCE_PROBES_PASSED')throw Error('Attendance proof failed');
 for(const t of [...tournament.addedTables,'public.phase38_attendance_receipts'])if(query('SELECT count(*) FROM '+t+';')!=='0')throw Error('Synthetic rows not rolled back');
 stage='phase38-contracts';
 const p38=readMetadata(),l38=criticalLedger(staticContracts,automationMetadata,p38,catalog);
 // Phase 38.1 retires the client-supplied published_by literal; keep its
 // structural proof instead of counting a removed frontend reference.
 const retiredPublicationActor=!staticContracts.sites.some(s=>s.name==='competition_brackets'&&s.columns.includes('published_by'))&&p38.tables.competition_brackets?.includes('published_by')?1:0;
 if(p38.rls!==p38.tableCount||p38.tableCount!==automationMetadata.tableCount+tournament.addedTables.length+1||p38.enums!==automationMetadata.enums+tournament.enumCount||l38.resolvedObjects<24||l38.resolvedOriginalColumns+retiredPublicationActor<22||l38.critical.newlyVisibleColumns!==0||!pendingPhase383Only(l38)||l38.current.matchingSites<=l38.baseline.matchingSites)throw Error('Phase38 coverage regression');
 save('phase38-contract-ledger.json',{revision,...l38});
 phase38Summary={schema:1,revision,scope:'local-tournament-structure-and-attendance-fixture',publication:'blocked',productionAccess:0,historicalDataExecuted:0,tableCount:p38.tableCount,rlsTables:p38.rls,columns:p38.columns,enums:p38.enums,baseline:l38.baseline,current:l38.current,critical:l38.critical,resolvedObjects:l38.resolvedObjects,resolvedOriginalColumns:l38.resolvedOriginalColumns,newlyVisibleColumns:l38.newlyVisibleColumns.length,lockedStructuralTables:tournament.addedTables.length-1,attendanceScope:'passed',attendanceReplay:'passed',staleWriteDenied:'passed',directMutationDenied:'passed'};

 stage='phase381-provenance';
 const eventDraw=fixture('../../supabase/fixes/20261229_phase381_event_draw.sql');
 if(verifyPhase381(catalog,eventDraw)!==3)throw Error('Historical provenance incomplete');
 query(eventDraw);
 stage='phase381-probes';
 if(query(fixture('./phase381-probes.sql'))!=='PHASE381_PROBES_PASSED')throw Error('Event/draw probes failed');
 for(const t of ['public.event_checkins','public.bracket_approval_requests','public.bout_events'])if(query('SELECT count(*) FROM '+t+';')!=='0')throw Error('Synthetic data not rolled back');
 if(query("SELECT bool_or(has_table_privilege(r,'public.bout_events','SELECT,INSERT,UPDATE,DELETE')) FROM unnest(ARRAY['anon','authenticated','service_role']) r;")!=='f')throw Error('Journal unexpectedly exposed');
 stage='phase381-contracts';
 const m381=readMetadata(),l381=criticalLedger(staticContracts,p38,m381,catalog);
 if(m381.rls!==m381.tableCount||m381.tableCount!==p38.tableCount||m381.columns!==p38.columns+2||!pendingPhase383Only(l381)||l381.critical.newlyVisibleColumns!==0||l381.resolvedObjects<4||l381.current.matchingSites<=l381.baseline.matchingSites)throw Error('Phase381 contract regression');
 save('phase381-contract-ledger.json',{revision,...l381});
 phase381Summary={schema:1,revision,scope:'local-event-draw-fixture',publication:'blocked',productionAccess:0,historicalDataExecuted:0,tableCount:m381.tableCount,rlsTables:m381.rls,columns:m381.columns,enums:m381.enums,baseline:l381.baseline,current:l381.current,critical:l381.critical,resolvedObjects:l381.resolvedObjects,resolvedOriginalColumns:l381.resolvedOriginalColumns,newlyVisibleColumns:l381.newlyVisibleColumns.length,eventScope:'passed',drawAtomic:'passed',directWritesDenied:'passed',journal:'locked',badge:'unverified'};

 stage='phase382-badges-journal';
 query(fixture('../../supabase/fixes/20261229_phase382_badges_journal.sql'));
 for(const t of ['phase382_badges','phase382_badge_scans'])if(query("SELECT bool_or(has_table_privilege(r,'public."+t+"','SELECT,INSERT,UPDATE,DELETE')) FROM unnest(ARRAY['anon','authenticated','service_role']) r;")!=='f')throw Error('Badge table exposed');
 stage='phase382-probes';
 if(query(fixture('./phase382-probes.sql'))!=='PHASE382_PROBES_PASSED')throw Error('Badge/journal probes failed');
 for(const t of ['phase382_badges','phase382_badge_scans','bout_events'])if(query('SELECT count(*) FROM public.'+t+';')!=='0')throw Error('Synthetic data not rolled back');
 stage='phase382-contracts';
 const m382=readMetadata(),l382=criticalLedger(staticContracts,m381,m382,catalog);
 if(m382.rls!==m382.tableCount||m382.tableCount!==m381.tableCount+2||!pendingPhase383Only(l382)||l382.critical.newlyVisibleColumns!==0||l382.resolvedObjects<4||l382.current.matchingSites<=l382.baseline.matchingSites)throw Error('Phase382 contract regression '+JSON.stringify({tables:m382.tableCount,rls:m382.rls,priorTables:m381.tableCount,resolved:l382.resolvedObjects,current:l382.current,baseline:l382.baseline,critical:l382.critical}));
 const badgeSignatures={phase382_issue_badges:['p_competition','p_athletes','p_from','p_until','p_zones'],phase382_scan_badge:['p_competition','p_token','p_gate','p_zone'],phase382_badge_history:['p_competition'],phase382_append_bout:['p_action','p_competition','p_bout','p_pairing','p_type','p_side','p_delta','p_red','p_blue','p_red_gj','p_blue_gj','p_clock','p_note']};
 for(const [name,args] of Object.entries(badgeSignatures)){
  const sites=staticContracts.sites.filter(s=>s.kind==='rpc'&&s.name===name);
  if(!sites.length||sites.some(s=>JSON.stringify(s.rpcArgs)!==JSON.stringify([...args].sort())))throw Error('Phase382 RPC signature mismatch '+name);
 }
 save('phase382-contract-ledger.json',{revision,...l382});
 phase382Summary={schema:1,revision,scope:'local-badge-journal-fixture',publication:'blocked',productionAccess:0,historicalDataExecuted:0,tableCount:m382.tableCount,rlsTables:m382.rls,columns:m382.columns,enums:m382.enums,baseline:l382.baseline,current:l382.current,critical:l382.critical,resolvedObjects:l382.resolvedObjects,resolvedOriginalColumns:l382.resolvedOriginalColumns,badgeScope:'passed',revocation:'passed',journalReplay:'passed',directWritesDenied:'passed'};

 stage='phase383-provenance';
 const sportDecisions=fixture('../../supabase/fixes/20261229_phase383_sport_decisions.sql');
 if(verifyPhase383(catalog,sportDecisions)!==4)throw Error('Phase383 historical provenance incomplete');
 query(sportDecisions);
 stage='phase383-probes';
 if(query(fixture('./phase383-probes.sql'))!=='PHASE383_PROBES_PASSED')throw Error('Sport decision proof failed');
 if(query("SELECT bool_or(has_table_privilege(r,'public.phase383_sport_actions','SELECT,INSERT,UPDATE,DELETE')) FROM unnest(ARRAY['anon','authenticated','service_role']) r;")!=='f')throw Error('Sport audit exposed');
 for(const t of ['phase383_sport_actions','match_result_validations','match_result_audit_trail','match_protests','director_results_approvals'])if(query('SELECT count(*) FROM public.'+t+';')!=='0')throw Error('Synthetic data not rolled back');
 stage='phase383-contracts';
 const m383=readMetadata(),l383=criticalLedger(staticContracts,m382,m383,catalog);
 if(m383.rls!==m383.tableCount||m383.tableCount!==m382.tableCount+1||m383.columns!==m382.columns+16||l383.critical.remaining!==0||l383.critical.newlyVisibleColumns!==0||l383.resolvedObjects<5||l383.current.matchingSites<=l383.baseline.matchingSites)throw Error('Phase383 contract regression '+JSON.stringify({tables:m383.tableCount,rls:m383.rls,columns:m383.columns,priorColumns:m382.columns,resolved:l383.resolvedObjects,baseline:l383.baseline,current:l383.current,critical:l383.critical}));
 save('phase383-contract-ledger.json',{revision,...l383});
 phase383Summary={schema:1,revision,scope:'local-sport-decision-fixture',publication:'blocked',productionAccess:0,historicalDataExecuted:0,tableCount:m383.tableCount,rlsTables:m383.rls,columns:m383.columns,enums:m383.enums,baseline:l383.baseline,current:l383.current,critical:l383.critical,resolvedObjects:l383.resolvedObjects,resolvedOriginalColumns:l383.resolvedOriginalColumns,claims:'passed',scoreFreeze:'passed',atomicAudit:'passed',staleAttestationDenied:'passed'};

 stage='phase384-provenance';
 const appealSql=fixture('../../supabase/fixes/20261229_phase384_appeals.sql');
 if(verifyPhase384(root,appealSql)!==33)throw Error('Phase384 historical provenance incomplete');
 query(appealSql);
 stage='phase384-probes';
 if(query(fixture('./phase384-probes.sql'))!=='PHASE384_PROBES_PASSED')throw Error('Appeal proof failed');
 for(const t of ['competition_protests','bracket_matches','formal_appeal_timeline_events','bracket_rollback_log','leaderboard_publish_log','bracket_advancement_log','phase384_attachments','phase384_leaderboard_actions'])if(query('SELECT count(*) FROM public.'+t+';')!=='0')throw Error('Synthetic data not rolled back');
 if(query("SELECT count(*) FROM storage.objects;")!=='0')throw Error('Synthetic attachment not rolled back');
 stage='phase384-contracts';
 const m384=readMetadata(),l384=criticalLedger(staticContracts,m383,m384,catalog);
 if(m384.rls!==m384.tableCount||m384.tableCount!==m383.tableCount+8||l384.critical.remaining!==0||l384.critical.newlyVisibleColumns!==0||l384.resolvedObjects<6||l384.current.matchingSites<=l384.baseline.matchingSites)throw Error('Phase384 contract regression '+JSON.stringify({tables:m384.tableCount,rls:m384.rls,resolved:l384.resolvedObjects,current:l384.current,critical:l384.critical,newlyVisible:l384.newlyVisibleColumns.map(x=>x.name)}));
 save('phase384-contract-ledger.json',{revision,...l384});
 phase384Summary={schema:1,revision,scope:'local-appeal-fixture',publication:'blocked',productionAccess:0,historicalDataExecuted:0,tableCount:m384.tableCount,rlsTables:m384.rls,columns:m384.columns,enums:m384.enums,baseline:l384.baseline,current:l384.current,critical:l384.critical,resolvedObjects:l384.resolvedObjects,resolvedOriginalColumns:l384.resolvedOriginalColumns,appealScope:'passed',atomicTimeline:'passed',attachmentMetadata:'passed',batchPublication:'passed'};
 stage='phase385-provenance';
 const reconciliationSql=fixture('../../supabase/fixes/20261229_phase385_reconciliation.sql');
 if(verifyPhase385(root,reconciliationSql)!==2)throw Error('Phase385 historical provenance incomplete');
 query(reconciliationSql);
 stage='phase385-probes';
 if(query(fixture('./phase385-probes.sql'))!=='PHASE385_PROBES_PASSED')throw Error('Correction proof failed');
 for(const t of ['federation_ranking_points_history','club_medal_leaderboard','phase385_reconciliation_receipts','phase385_notification_receipts'])if(query('SELECT count(*) FROM public.'+t+';')!=='0')throw Error('Synthetic data not rolled back');
 stage='phase385-contracts';
 const m385=readMetadata(),l385=criticalLedger(staticContracts,m384,m385,catalog);
 if(m385.rls!==m385.tableCount||m385.tableCount!==m384.tableCount+4||l385.critical.remaining!==0||l385.critical.newlyVisibleColumns!==0||l385.resolvedObjects<3)throw Error('Phase385 contract regression '+JSON.stringify({tables:m385.tableCount,rls:m385.rls,resolved:l385.resolvedObjects,current:l385.current,critical:l385.critical,newlyVisible:l385.newlyVisibleColumns.map(x=>x.name)}));
 save('phase385-contract-ledger.json',{revision,...l385});
 phase385Summary={schema:1,revision,scope:'local-correction-ranking-fixture',publication:'blocked',productionAccess:0,historicalDataExecuted:0,tableCount:m385.tableCount,rlsTables:m385.rls,columns:m385.columns,enums:m385.enums,baseline:l385.baseline,current:l385.current,critical:l385.critical,resolvedObjects:l385.resolvedObjects,resolvedOriginalColumns:l385.resolvedOriginalColumns,correction:'passed',replay:'passed',clubRanking:'passed',individualNotice:'passed'};
 stage='phase386-provenance';
 const rankingSql=fixture('../../supabase/fixes/20261229_phase386_federal_rankings.sql');
 if(verifyPhase386(root,rankingSql)!==6)throw Error('Phase386 historical provenance incomplete');
 query(rankingSql);
 stage='phase386-probes';
 if(query(fixture('./phase386-probes.sql'))!=='PHASE386_PROBES_PASSED')throw Error('Federal ranking proof failed');
 for(const t of ['federation_ranking_points_history','athlete_federal_rankings','phase386_ranking_receipts'])if(query('SELECT count(*) FROM public.'+t+';')!=='0')throw Error('Synthetic data not rolled back');
 stage='phase386-contracts';
 const m386=readMetadata(),l386=criticalLedger(staticContracts,m385,m386,catalog);
 if(m386.rls!==m386.tableCount||m386.tableCount!==m385.tableCount+1||l386.critical.remaining!==0||l386.critical.newlyVisibleColumns!==0)throw Error('Phase386 contract regression '+JSON.stringify({tables:m386.tableCount,rls:m386.rls,current:l386.current,critical:l386.critical}));
 save('phase386-contract-ledger.json',{revision,...l386});
 phase386Summary={schema:1,revision,scope:'local-federal-ranking-fixture',publication:'blocked',productionAccess:0,historicalDataExecuted:0,tableCount:m386.tableCount,rlsTables:m386.rls,columns:m386.columns,enums:m386.enums,baseline:l386.baseline,current:l386.current,critical:l386.critical,resolvedObjects:l386.resolvedObjects,resolvedOriginalColumns:l386.resolvedOriginalColumns,ranking:'passed',replay:'passed',sourceSeal:'passed'};
 stage='phase387-reconciliation';
 query(fixture('../../supabase/fixes/20261229_phase387_ranking_reconciliation.sql'));
 stage='phase387-probes';
 if(query(fixture('./phase387-probes.sql'))!=='PHASE387_PROBES_PASSED')throw Error('Historical reconciliation proof failed');
 for(const t of ['federation_ranking_points_history','athlete_federal_rankings','phase386_ranking_receipts','phase387_ranking_reviews'])if(query('SELECT count(*) FROM public.'+t+';')!=='0')throw Error('Synthetic data not rolled back');
 // A separate local connection holds the exact shared ranking lock. A second
 // connection must fail to acquire it, then succeed after rollback.
 stage='phase387-lock-contention';
 const lockOwner=spawn(join(bin,'psql'),['-X','-h',socket,'-p','17655','-U','fixture_admin','-w','-d','postgres','-qAt','-v','ON_ERROR_STOP=1'],{env,stdio:['pipe','pipe','pipe']});
 try{
  await new Promise((resolve,reject)=>{
   let seen=''; const timeout=setTimeout(()=>reject(Error('Advisory lock holder timeout')),10000);
   lockOwner.stdout.on('data',chunk=>{seen+=chunk.toString();if(seen.includes('PHASE387_LOCK_HELD')){clearTimeout(timeout);resolve();}});
   lockOwner.once('error',e=>{clearTimeout(timeout);reject(e);});
   lockOwner.once('exit',()=>{clearTimeout(timeout);reject(Error('Lock holder exited early'));});
   lockOwner.stdin.write("BEGIN; SELECT pg_advisory_xact_lock(365,61); SELECT 'PHASE387_LOCK_HELD';\n");
  });
  if(query('SELECT pg_try_advisory_xact_lock(365,61);')!=='f')throw Error('Concurrent ranking lock was not exclusive');
  await new Promise((resolve,reject)=>{
   const timeout=setTimeout(()=>reject(Error('Lock holder cleanup timeout')),10000);
   lockOwner.once('exit',code=>{clearTimeout(timeout);code===0?resolve():reject(Error('Lock holder failed'));});
   lockOwner.stdin.end('ROLLBACK;\n');
  });
  if(query('SELECT pg_try_advisory_xact_lock(365,61);')!=='t')throw Error('Ranking lock was not released');
 }finally{if(lockOwner.exitCode===null)lockOwner.kill();}
 stage='phase387-contracts';
 const m387=readMetadata(),l387=criticalLedger(staticContracts,m386,m387,catalog);
 if(m387.rls!==m387.tableCount||m387.tableCount!==m386.tableCount+1||l387.critical.remaining!==0||l387.critical.newlyVisibleColumns!==0)throw Error('Phase387 contract regression '+JSON.stringify({tables:m387.tableCount,rls:m387.rls,current:l387.current,critical:l387.critical}));
 save('phase387-contract-ledger.json',{revision,...l387});
 phase387Summary={schema:1,revision,scope:'local-historical-ranking-review',publication:'blocked',productionAccess:0,historicalDataExecuted:0,tableCount:m387.tableCount,rlsTables:m387.rls,columns:m387.columns,enums:m387.enums,baseline:l387.baseline,current:l387.current,critical:l387.critical,resolvedObjects:l387.resolvedObjects,resolvedOriginalColumns:l387.resolvedOriginalColumns,adoption:'passed',dualControl:'passed',aggregateRepair:'passed',staleApproval:'passed',twoConnectionLock:'passed'};
 stage='phase388-postpublication';
 query(fixture('../../supabase/fixes/20261229_phase388_postpublication.sql'));
 stage='phase388-probes';
 if(query(fixture('./phase388-probes.sql'))!=='PHASE388_PROBES_PASSED')throw Error('Postpublication proof failed');
 for(const t of ['federation_ranking_points_history','athlete_federal_rankings','phase388_postpublication_appeals','phase388_counter_entries','phase388_collective_reviews'])if(query('SELECT count(*) FROM public.'+t+';')!=='0')throw Error('Synthetic data not rolled back');
 stage='phase388-contracts';
 const m388=readMetadata(),l388=criticalLedger(staticContracts,m387,m388,catalog);
 if(m388.rls!==m388.tableCount||m388.tableCount!==m387.tableCount+3||l388.critical.remaining!==0||l388.critical.newlyVisibleColumns!==0)throw Error('Phase388 contract regression '+JSON.stringify({tables:m388.tableCount,rls:m388.rls,current:l388.current,critical:l388.critical}));
 save('phase388-contract-ledger.json',{revision,...l388});
 phase388Summary={schema:1,revision,scope:'local-postpublication-fixture',publication:'blocked',productionAccess:0,historicalDataExecuted:0,tableCount:m388.tableCount,rlsTables:m388.rls,columns:m388.columns,enums:m388.enums,baseline:l388.baseline,current:l388.current,critical:l388.critical,resolvedObjects:l388.resolvedObjects,resolvedOriginalColumns:l388.resolvedOriginalColumns,appeal:'passed',counterEntry:'passed',collective:'passed',publicProjection:'passed'};
 stage='phase389-versioned-awards';
 query(fixture('../../supabase/fixes/20261229_phase389_versioned_awards.sql'));
 stage='phase389-probes';
 if(query(fixture('./phase389-probes.sql'))!=='PHASE389_PROBES_PASSED')throw Error('Versioned awards proof failed');
 for(const t of ['phase389_reviews','phase389_entries','phase389_documents','federation_ranking_points_history','club_medal_leaderboard'])if(query('SELECT count(*) FROM public.'+t+';')!=='0')throw Error('Synthetic data not rolled back');
 stage='phase389-contracts';
 const m389=readMetadata(),l389=criticalLedger(staticContracts,m388,m389,catalog);
 if(m389.rls!==m389.tableCount||m389.tableCount!==m388.tableCount+3||l389.critical.remaining!==0||l389.critical.newlyVisibleColumns!==0)throw Error('Phase389 contract regression '+JSON.stringify({tables:m389.tableCount,rls:m389.rls,current:l389.current,critical:l389.critical}));
 save('phase389-contract-ledger.json',{revision,...l389});
 phase389Summary={schema:1,revision,scope:'local-versioned-awards-fixture',publication:'blocked',productionAccess:0,historicalDataExecuted:0,tableCount:m389.tableCount,rlsTables:m389.rls,columns:m389.columns,enums:m389.enums,baseline:l389.baseline,current:l389.current,critical:l389.critical,resolvedObjects:l389.resolvedObjects,resolvedOriginalColumns:l389.resolvedOriginalColumns,complexPermutation:'passed',chainedRevision:'passed',staleReview:'passed',documentVersion:'passed',collectiveMedals:'passed'};
 stage='phase39-institutional';
 query(fixture('../../supabase/fixes/20261229_phase39_institutional.sql'));
 stage='phase39-probes';
 const phase39BaseProbes=fixture('./phase389-probes.sql');
 const phase39Trailer="ROLLBACK;\nSELECT 'PHASE389_PROBES_PASSED';";
 if(!phase39BaseProbes.includes(phase39Trailer)||query(phase39BaseProbes.replace(phase39Trailer,()=>fixture('./phase39-probes.sql')+"\nROLLBACK;\nSELECT 'PHASE39_PROBES_PASSED';"))!=='PHASE39_PROBES_PASSED')throw Error('Institutional proof failed');
 for(const t of ['phase39_records','phase39_events','phase39_access','document_versions','federation_documents','stage_certificates'])if(query('SELECT count(*) FROM public.'+t+';')!=='0')throw Error('Synthetic data not rolled back');
 stage='phase39-contracts';
 const m39=readMetadata(),l39=criticalLedger(staticContracts,m389,m39,catalog);
 if(m39.rls!==m39.tableCount||m39.tableCount!==m389.tableCount+4||l39.critical.remaining!==0||l39.critical.newlyVisibleColumns!==0)throw Error('Phase39 contract regression '+JSON.stringify({tables:m39.tableCount,rls:m39.rls,current:l39.current,critical:l39.critical}));
 save('phase39-contract-ledger.json',{revision,...l39});
 phase39Summary={schema:1,revision,scope:'local-institutional-fixture',publication:'blocked',productionAccess:0,historicalDataExecuted:0,tableCount:m39.tableCount,rlsTables:m39.rls,columns:m39.columns,enums:m39.enums,baseline:l39.baseline,current:l39.current,critical:l39.critical,resolvedObjects:l39.resolvedObjects,resolvedOriginalColumns:l39.resolvedOriginalColumns,dualControl:'passed',recipientIsolation:'passed',publicMinimization:'passed',immutableLedger:'passed',repositoryVersion:'passed'};
 stage='phase391-grade-passport';
 query(fixture('../../supabase/fixes/20261229_phase391_grade_passport.sql'));
 stage='phase391-probes';
 if(query(fixture('./phase391-probes.sql'))!=='PHASE391_PROBES_PASSED')throw Error('Grade passport proof failed');
 for(const t of ['phase391_grades','phase391_guardians','phase391_events','phase391_access','phase391_result_notices','exam_certificate_emails'])if(query('SELECT count(*) FROM public.'+t+';')!=='0')throw Error('Synthetic data not rolled back');
 stage='phase391-contracts';
 const m391=readMetadata(),l391=criticalLedger(staticContracts,m39,m391,catalog);
 if(m391.rls!==m391.tableCount||m391.tableCount!==m39.tableCount+6||l391.critical.remaining!==0||l391.critical.newlyVisibleColumns!==0)throw Error('Phase391 contract regression '+JSON.stringify({tables:m391.tableCount,rls:m391.rls,current:l391.current,critical:l391.critical}));
 save('phase391-contract-ledger.json',{revision,...l391});
 phase391Summary={schema:1,revision,scope:'local-grade-passport-fixture',publication:'blocked',productionAccess:0,historicalDataExecuted:0,tableCount:m391.tableCount,rlsTables:m391.rls,columns:m391.columns,enums:m391.enums,baseline:l391.baseline,current:l391.current,critical:l391.critical,resolvedObjects:l391.resolvedObjects,resolvedOriginalColumns:l391.resolvedOriginalColumns,gradeSource:'passed',dualControl:'passed',guardianScope:'passed',recipientIsolation:'passed',privateDelivery:'passed',immutableLedger:'passed'};
 stage='phase392-passport-trust';
 query(fixture('../../supabase/fixes/20261229_phase392_passport_trust.sql'));
 stage='phase392-probes';
 const base392=fixture('./phase391-probes.sql').split('SET ROLE authenticated;')[0];
 if(query(base392+fixture('./phase392-probes.sql'))!=='PHASE392_PROBES_PASSED')throw Error('Passport trust proof failed');
 for(const t of ['phase392_keys','phase392_cases','phase392_events','phase392_anchors','phase392_access','athlete_club_transfers','athlete_milestones','belt_exam_sessions','belt_exam_candidates','belt_grading_rules'])if(query('SELECT count(*) FROM public.'+t+';')!=='0')throw Error('Synthetic data not rolled back');
 stage='phase392-contracts';
 const m392=readMetadata(),l392=criticalLedger(staticContracts,m391,m392,catalog);
 if(m392.rls!==m392.tableCount||m392.tableCount!==m391.tableCount+8||l392.critical.remaining!==0||l392.critical.newlyVisibleColumns!==0)throw Error('Phase392 contract regression '+JSON.stringify({tables:m392.tableCount,rls:m392.rls,current:l392.current,critical:l392.critical}));
 save('phase392-contract-ledger.json',{revision,...l392});
 phase392Summary={schema:1,revision,scope:'local-passport-trust-fixture',publication:'blocked',productionAccess:0,historicalDataExecuted:0,tableCount:m392.tableCount,rlsTables:m392.rls,columns:m392.columns,enums:m392.enums,baseline:l392.baseline,current:l392.current,critical:l392.critical,resolvedObjects:l392.resolvedObjects,resolvedOriginalColumns:l392.resolvedOriginalColumns,historyScope:'passed',keyLifecycle:'passed',archiveAnchor:'passed',consentBoundTransfer:'passed',mandateWithdrawal:'passed',correctionLedger:'passed'};
 stage='phase393a-grade-reconciliation';
 query(fixture('./phase393a-approval-types-candidate.sql'));
 stage='phase393a-g29-candidate';
 query(fixture('./phase393a-g29-license-correction-candidate.sql'));
 stage='phase393a-g30-candidate';
 query(fixture('./phase393a-g30-license-alias-candidate.sql'));
 stage='phase393a-g31-candidate';
 query(fixture('./phase393a-g31-identity-reconciliation-candidate.sql'));
 stage='phase393a-probes';
 if(query("SELECT CASE WHEN (SELECT relrowsecurity FROM pg_catalog.pg_class WHERE oid='public.grade_passages'::regclass) AND NOT has_table_privilege('authenticated','public.grade_passages','SELECT') AND NOT has_table_privilege('anon','public.grade_passages','INSERT') AND (SELECT count(*) FROM public.grade_passages)=0 AND EXISTS(SELECT 1 FROM pg_catalog.pg_constraint WHERE conrelid='public.exam_session_candidates'::regclass AND confrelid='public.grade_passages'::regclass AND contype='f' AND confdeltype='r') THEN 'PHASE393A_PROBES_PASSED' ELSE 'FAILED' END;")!=='PHASE393A_PROBES_PASSED')throw Error('Phase393a grade reconciliation proof failed');
 const m393a=readMetadata(),l393a=criticalLedger(staticContracts,m392,m393a,catalog);
 if(m393a.rls!==m393a.tableCount||m393a.tableCount!==m392.tableCount+46||l393a.critical.remaining!==0||l393a.critical.newlyVisibleColumns!==0)throw Error('Phase393a contract regression');
 save('phase393a-contract-ledger.json',{revision,...l393a});
 // Exercise real constraints in a rollback-only synthetic transaction.
 query(fixture('./phase393a-probes.sql'));
 stage='phase393a-g29-probes';
 if(query(fixture('./phase393a-g29-probes.sql'))!=='PHASE393A_G29_PROBES_PASSED')throw Error('G29 correction proof failed');
 if(query('SELECT count(*) FROM public.phase393a_license_correction_effects;')!=='0')throw Error('G29 synthetic data not rolled back');
 console.log('PHASE393A_G29_PROBES_PASSED');
 save('phase393a-g29-correction.json',{revision,scope:'rollback-only synthetic correction and renewal',productionAccess:0,transactionalApplication:'passed',historicalPreservation:'passed',authorityAndRetirement:'passed'});
 stage='phase393a-g30-probes';
 const g30Base=fixture('./phase393a-g29-probes.sql'),g30Trailer="END $$;\nROLLBACK;\nSELECT 'PHASE393A_G29_PROBES_PASSED';";
 if(!g30Base.endsWith(g30Trailer+'\n')||query(g30Base.replace(g30Trailer,()=>fixture('./phase393a-g30-probes.sql')+"\nEND $$;\nROLLBACK;\nSELECT 'PHASE393A_G30_PROBES_PASSED';"))!=='PHASE393A_G30_PROBES_PASSED')throw Error('G30 alias and cancellation proof failed');
 for(const t of ['phase393a_license_aliases','phase393a_license_lookup_audit','phase393a_license_cancellation_requests','phase393a_license_cancellation_decisions'])if(query('SELECT count(*) FROM public.'+t+';')!=='0')throw Error('G30 synthetic data not rolled back');
 console.log('PHASE393A_G30_PROBES_PASSED');
 save('phase393a-g30-aliases.json',{revision,scope:'rollback-only synthetic aliases, passport, document verification and cancellation',productionAccess:0,aliasSeal:'passed',identityScope:'passed',passportContinuity:'passed',historicalVerification:'passed',dualControl:'passed'});
 stage='phase393a-g31-probes';
 if(query(g30Base.replace(g30Trailer,()=>fixture('./phase393a-g31-probes.sql')+"\nEND $$;\nROLLBACK;\nSELECT 'PHASE393A_G31_PROBES_PASSED';"))!=='PHASE393A_G31_PROBES_PASSED')throw Error('G31 reconciliation and anonymous verification proof failed');
 for(const t of ['phase393a_identity_reconciliation_cases','phase393a_identity_reconciliation_decisions','phase393a_identity_reconciliation_effects'])if(query('SELECT count(*) FROM public.'+t+';')!=='0')throw Error('G31 synthetic data not rolled back');
 console.log('PHASE393A_G31_PROBES_PASSED');
 save('phase393a-g31-reconciliation.json',{revision,scope:'rollback-only synthetic reconciliation, heritage and anonymous document verification',productionAccess:0,atomicFinalDecision:'passed',identityResolution:'passed',sourceEvidence:'passed',passportIsolation:'passed',anonymousVerification:'passed'});
 stage='phase393a-concurrency';
 // Independent psql sessions on the disposable Unix socket only.
 const concurrentSql=sql=>new Promise((resolve,reject)=>{
 const child=spawn(join(bin,'psql'),['-X','-h',socket,'-p','17655','-U','fixture_admin','-w','-d','postgres','-qAt','-v','ON_ERROR_STOP=1'],{env,stdio:['pipe','pipe','pipe']});
 let out='',err='';const timer=setTimeout(()=>child.kill('SIGKILL'),15000);
 child.stdout.on('data',v=>out+=v);child.stderr.on('data',v=>err+=v);
 child.on('error',e=>{clearTimeout(timer);reject(e);});
 child.on('close',status=>{clearTimeout(timer);resolve({status,out:out.trim(),err});});
 child.stdin.on('error',()=>{});child.stdin.end(sql);
 });
 stage='phase393a-g32-candidate';
 query(fixture('./phase393a-g32-public-verification-candidate.sql'));
 stage='phase393a-g32-boundary';
 if(query(fixture('./phase393a-g32-boundary-probes.sql'))!=='PHASE393A_G32_BOUNDARY_PASSED')throw Error('G32 quota and grant boundary failed');
 stage='phase393a-g32-license';
 if(query(g30Base.replace(g30Trailer,()=>fixture('./phase393a-g32-license-probes.sql')+"\nEND $$;\nROLLBACK;\nSELECT 'PHASE393A_G32_LICENSE_PASSED';"))!=='PHASE393A_G32_LICENSE_PASSED')throw Error('G32 historical license proof failed');
 stage='phase393a-g32-document';
 // Temporarily enable prior verifier only in disposable rollback setup; G32 probes revoke it
 // before exercising the actual anonymous entry point. No privilege survives the transaction.
 const g32DocumentFixture=phase39BaseProbes.replace(phase39Trailer,()=> "GRANT EXECUTE ON FUNCTION public.phase39_check(uuid) TO anon,authenticated;\n"+fixture('./phase39-probes.sql')+fixture('./phase393a-g32-document-probes.sql')+"\nROLLBACK;\nSELECT 'PHASE393A_G32_DOCUMENT_PASSED';");
 if(query(g32DocumentFixture)!=='PHASE393A_G32_DOCUMENT_PASSED')throw Error('G32 competition document proof failed');
 stage='phase393a-g32-grade';
 const g32GradeTrailer="ROLLBACK;\nSELECT 'PHASE391_PROBES_PASSED';";
 const g32GradeBase=fixture('./phase391-probes.sql').replace('BEGIN;','BEGIN;\nGRANT EXECUTE ON FUNCTION public.phase391_check(uuid) TO anon,authenticated;');
 if(!g32GradeBase.includes(g32GradeTrailer)||query(g32GradeBase.replace(g32GradeTrailer,()=>fixture('./phase393a-g32-grade-probes.sql')+"\nROLLBACK;\nSELECT 'PHASE393A_G32_GRADE_PASSED';"))!=='PHASE393A_G32_GRADE_PASSED')throw Error('G32 grade proof failed');
 for(const t of ['phase393a_public_verification_quota','phase393a_public_verification_receipts'])if(query('SELECT count(*) FROM public.'+t+';')!=='0')throw Error('G32 synthetic data not rolled back');
 stage='phase393a-g32-quota-concurrency';
 // Avoid a minute boundary during the two-session ceiling test.
 const g32Seconds=Number(query("SELECT extract(second FROM clock_timestamp())::int;"));
 if(g32Seconds>=56)await new Promise(resolve=>setTimeout(resolve,(61-g32Seconds)*1000));
 const g32Bucket=query("INSERT INTO public.phase393a_public_verification_quota(bucket,attempts) VALUES(date_trunc('minute',clock_timestamp()),119) RETURNING bucket::text;");
 const g32QuotaCall=role=>concurrentSql("BEGIN; SET LOCAL ROLE "+role+"; SET LOCAL lock_timeout='5s'; SELECT public.phase393a_g32_verify_document('document',gen_random_uuid(),repeat('0',64),NULL)->>'status'; SELECT pg_sleep(0.5); COMMIT;");
 const g32QuotaRace=await Promise.all([g32QuotaCall('anon'),g32QuotaCall('authenticated')]);
 if(g32QuotaRace.some(x=>x.status!==0)||g32QuotaRace.filter(x=>x.out==='unavailable').length!==1||g32QuotaRace.filter(x=>x.out==='busy').length!==1||query("SELECT attempts FROM public.phase393a_public_verification_quota WHERE bucket='"+g32Bucket+"';")!=='120')throw Error('G32 concurrent shared quota failed');
 query("DELETE FROM public.phase393a_public_verification_quota WHERE bucket='"+g32Bucket+"';");
 if(query('SELECT count(*) FROM public.phase393a_public_verification_quota;')!=='0')throw Error('G32 concurrency synthetic quota not removed');
 save('phase393a-g32-quota-concurrency.json',{revision,sessions:2,accepted:1,throttled:1,productionAccess:0});
 stage='phase393a-g32-contracts';
 const mG32=readMetadata(),lG32=criticalLedger(staticContracts,m393a,mG32,catalog);
 if(mG32.rls!==mG32.tableCount||mG32.tableCount!==m393a.tableCount+2||lG32.critical.remaining!==0||lG32.critical.newlyVisibleColumns!==0)throw Error('G32 contract regression');
 save('phase393a-g32-contract-ledger.json',{revision,...lG32});
 save('phase393a-g32-public-verification.json',{revision,scope:'rollback-only synthetic public verification',productionAccess:0,publication:'blocked',tableCount:mG32.tableCount,rlsTables:mG32.rls,columns:mG32.columns,current:lG32.current,critical:lG32.critical,anonymousLicense:'passed',grade:'passed',competitionDocument:'passed',receiptIntegrity:'passed',legacyBypass:'blocked',sharedQuota:'passed',gatewayRateLimit:'not-qualified'});
 console.log('PHASE393A_G32_PROBES_PASSED');
 stage='phase393a-g33-candidate';
 query(fixture('./phase393a-g33-public-gateway-candidate.sql'));
 stage='phase393a-g33-boundary';
 const alignG33=async()=>{const seconds=Number(query("SELECT extract(second FROM clock_timestamp())::int;"));if(seconds>=54)await new Promise(resolve=>setTimeout(resolve,(61-seconds)*1000));};
 await alignG33();
 if(query(fixture('./phase393a-g33-boundary-probes.sql'))!=='PHASE393A_G33_BOUNDARY_PASSED')throw Error('G33 roles, quotas, archives or supervision failed');
 stage='phase393a-g33-license';
 if(query(g30Base.replace(g30Trailer,()=>fixture('./phase393a-g33-license-probes.sql')+"\nEND $$;\nROLLBACK;\nSELECT 'PHASE393A_G33_LICENSE_PASSED';"))!=='PHASE393A_G33_LICENSE_PASSED')throw Error('G33 historical verification regression');
 for(const t of ['phase393a_g33_service_windows','phase393a_g33_source_windows','phase393a_g33_archives','phase393a_public_verification_receipts','phase393a_public_verification_quota'])if(query('SELECT count(*) FROM public.'+t+';')!=='0')throw Error('G33 synthetic rows not rolled back');
 stage='phase393a-g33-source-concurrency';
 await alignG33();
 const g33Bucket=query("INSERT INTO public.phase393a_g33_service_windows(bucket,admitted,unmatched) VALUES(date_trunc('minute',clock_timestamp()),7,7) RETURNING bucket::text;");
 query("INSERT INTO public.phase393a_g33_source_windows(bucket,source_key,attempts,misses) VALUES('"+g33Bucket+"',repeat('a',64),7,7); INSERT INTO public.phase393a_public_verification_quota(bucket,attempts) VALUES('"+g33Bucket+"',7);");
 const g33Call=()=>concurrentSql("BEGIN; SET LOCAL ROLE tkd365_g33_gateway; SET LOCAL lock_timeout='5s'; SELECT public.phase393a_g33_verify(repeat('a',64),'document',gen_random_uuid(),repeat('0',64),NULL)->>'status'; SELECT pg_sleep(0.5); COMMIT;");
 const g33Race=await Promise.all([g33Call(),g33Call()]);
 if(g33Race.some(x=>x.status!==0)||g33Race.filter(x=>x.out==='unavailable').length!==1||g33Race.filter(x=>x.out==='busy').length!==1||query("SELECT attempts||':'||misses||':'||limited FROM public.phase393a_g33_source_windows WHERE bucket='"+g33Bucket+"';")!=='8:8:true')throw Error('G33 concurrent source boundary failed');
 query("DELETE FROM public.phase393a_g33_source_windows WHERE bucket='"+g33Bucket+"'; DELETE FROM public.phase393a_g33_service_windows WHERE bucket='"+g33Bucket+"'; DELETE FROM public.phase393a_public_verification_quota WHERE bucket='"+g33Bucket+"';");
 stage='phase393a-g33-contracts';
 const mG33=readMetadata(),lG33=criticalLedger(staticContracts,mG32,mG33,catalog);
 if(mG33.rls!==mG33.tableCount||mG33.tableCount!==mG32.tableCount+3||lG33.critical.remaining!==0||lG33.critical.newlyVisibleColumns!==0)throw Error('G33 contract regression');
 save('phase393a-g33-public-gateway.json',{revision,productionAccess:0,publication:'blocked',scope:'disposable synthetic fixture',tableCount:mG33.tableCount,rlsTables:mG33.rls,dedicatedRoles:'passed',sharedSourceQuota:'passed',archiveIntegrity:'passed',supervision:'passed',historicalLicense:'passed',highAvailability:'not-qualified'});
 save('phase393a-g33-contract-ledger.json',{revision,...lG33});
 console.log('PHASE393A_G33_PROBES_PASSED');
 stage='phase393a-g34-candidate';
 query(fixture('./phase393a-g34-trust-chain-candidate.sql'));
 stage='phase393a-g34-boundary';
 if(query(fixture('./phase393a-g34-boundary-probes.sql'))!=='PHASE393A_G34_PROBES_PASSED')throw Error('G34 governance, custody or role boundary failed');
 for(const t of ['phase393a_g34_key_requests','phase393a_g34_key_approvals','phase393a_g34_key_events','phase393a_g34_archive_anchors','phase393a_g34_restorations','phase393a_g33_archives','phase393a_public_verification_receipts'])if(query('SELECT count(*) FROM public.'+t+';')!=='0')throw Error('G34 synthetic data not rolled back');
 stage='phase393a-g34-contracts';
 const mG34=readMetadata(),lG34=criticalLedger(staticContracts,mG33,mG34,catalog);
 if(mG34.rls!==mG34.tableCount||mG34.tableCount!==mG33.tableCount+5||lG34.critical.remaining!==0||lG34.critical.newlyVisibleColumns!==0)throw Error('G34 contract regression');
 save('phase393a-g34-trust-chain.json',{revision,productionAccess:0,publication:'blocked',scope:'disposable structural attestor fixture (cryptography exercised separately)',tableCount:mG34.tableCount,rlsTables:mG34.rls,independentApprovals:'passed',rotationAndRevocation:'passed',archiveBinding:'passed',restorationLedger:'passed',immutable:'passed',physicalWorm:'not-qualified',productionTsa:'not-qualified',highAvailability:'not-qualified'});
 save('phase393a-g34-contract-ledger.json',{revision,...lG34});
 console.log('PHASE393A_G34_PROBES_PASSED');
 stage='phase393a-g35-candidate';
 query(fixture('./phase393a-g35-archive-operations-candidate.sql'));
 stage='phase393a-g35-boundary';
 if(query(fixture('./phase393a-g35-boundary-probes.sql'))!=='PHASE393A_G35_PROBES_PASSED')throw Error('G35 queue, leases or archive handoff failed');
 for(const t of ['phase393a_g35_archive_jobs','phase393a_g35_job_events','phase393a_g34_archive_anchors','phase393a_g33_archives','phase393a_public_verification_receipts'])if(query('SELECT count(*) FROM public.'+t+';')!=='0')throw Error('G35 synthetic data not rolled back');
 stage='phase393a-g35-contracts';
 const mG35=readMetadata(),lG35=criticalLedger(staticContracts,mG34,mG35,catalog);
 if(mG35.rls!==mG35.tableCount||mG35.tableCount!==mG34.tableCount+2||lG35.critical.remaining!==0||lG35.critical.newlyVisibleColumns!==0)throw Error('G35 contract regression');
 save('phase393a-g35-archive-operations.json',{revision,productionAccess:0,publication:'blocked',scope:'disposable synthetic archive queue',tableCount:mG35.tableCount,rlsTables:mG35.rls,discovery:'passed',leaseRecovery:'passed',spoolBinding:'passed',independentCompletion:'passed',sealedHistory:'passed',physicalWorm:'not-qualified',scheduler:'not-activated'});
 save('phase393a-g35-contract-ledger.json',{revision,...lG35});
 console.log('PHASE393A_G35_PROBES_PASSED');
 stage='phase393a-g36-candidate';
 query(fixture('./phase393a-g36-continuity-candidate.sql'));
 stage='phase393a-g36-boundary';
 if(query(fixture('./phase393a-g36-boundary-probes.sql'))!=='PHASE393A_G36_PROBES_PASSED')throw Error('G36 continuity boundary failed');
 for(const t of ['phase393a_g36_inventories','phase393a_g36_exercises','phase393a_g36_observations','phase393a_g36_incidents','phase393a_g36_incident_events','phase393a_g34_archive_anchors','phase393a_public_verification_receipts'])if(query('SELECT count(*) FROM public.'+t+';')!=='0')throw Error('G36 synthetic data not rolled back');
 stage='phase393a-g36-contracts';
 const mG36=readMetadata(),lG36=criticalLedger(staticContracts,mG35,mG36,catalog);
 if(mG36.rls!==mG36.tableCount||mG36.tableCount!==mG35.tableCount+5||lG36.critical.remaining!==0||lG36.critical.newlyVisibleColumns!==0)throw Error('G36 contract regression');
 save('phase393a-g36-continuity.json',{revision,productionAccess:0,publication:'blocked',scope:'disposable synthetic continuity',tableCount:mG36.tableCount,rlsTables:mG36.rls,roleBoundary:'passed',inventory:'passed',incidentGovernance:'passed',revocation:'passed',sealedHistory:'passed',physicalWorm:'not-qualified',scheduler:'not-activated'});
 save('phase393a-g36-contract-ledger.json',{revision,...lG36});
 console.log('PHASE393A_G36_PROBES_PASSED');
 stage='phase393a-g37-candidate';
 query(fixture('./phase393a-g37-qualification-candidate.sql'));
 stage='phase393a-g37-boundary';
 if(query(fixture('./phase393a-g37-boundary-probes.sql'))!=='PHASE393A_G37_PROBES_PASSED')throw Error('G37 qualification boundary failed');
 for(const t of ['phase393a_g37_audits','phase393a_g37_approvals','phase393a_g37_snapshots','phase393a_g37_pairs','phase393a_g37_anchors','phase393a_g36_incidents','phase393a_g35_job_events'])if(query('SELECT count(*) FROM public.'+t+';')!=='0')throw Error('G37 synthetic data not rolled back');
 stage='phase393a-g37-contracts';
 const mG37=readMetadata(),lG37=criticalLedger(staticContracts,mG36,mG37,catalog);
 if(mG37.rls!==mG37.tableCount||mG37.tableCount!==mG36.tableCount+5||lG37.critical.remaining!==0||lG37.critical.newlyVisibleColumns!==0)throw Error('G37 contract regression');
 save('phase393a-g37-qualification.json',{revision,productionAccess:0,publication:'blocked',scope:'disposable structural qualification',tableCount:mG37.tableCount,rlsTables:mG37.rls,audit:'passed',anchorBinding:'passed',independentApproval:'passed',latch:'passed',physicalWorm:'not-qualified',realFailover:'not-qualified'});
 save('phase393a-g37-contract-ledger.json',{revision,...lG37});
 console.log('PHASE393A_G37_PROBES_PASSED');
 stage='phase393a-g38-candidate';
 query(fixture('./phase393a-g38-industrialization-candidate.sql'));
 stage='phase393a-g38-boundary';
 if(query(fixture('./phase393a-g38-boundary-probes.sql'))!=='PHASE393A_G38_PROBES_PASSED')throw Error('G38 industrialization boundary failed');
 for(const t of ['phase393a_g38_campaigns','phase393a_g38_segments','phase393a_g38_rechecks','phase393a_g38_campaign_seals','phase393a_g38_witness_requests','phase393a_g38_witness_approvals','phase393a_g38_witness_events','phase393a_g38_evidence','phase393a_g38_dossiers','phase393a_g37_anchors'])if(query('SELECT count(*) FROM public.'+t+';')!=='0')throw Error('G38 synthetic data not rolled back');
 stage='phase393a-g38-contracts';
 const mG38=readMetadata(),lG38=criticalLedger(staticContracts,mG37,mG38,catalog);
 if(mG38.rls!==mG38.tableCount||mG38.tableCount!==mG37.tableCount+9||lG38.critical.remaining!==0||lG38.critical.newlyVisibleColumns!==0)throw Error('G38 contract regression');
 save('phase393a-g38-industrialization.json',{revision,productionAccess:0,publication:'blocked',scope:'disposable structural qualification',tableCount:mG38.tableCount,rlsTables:mG38.rls,segmentedAudit:'passed',witnessLifecycle:'passed',dossierBoundary:'passed',physicalWorm:'not-qualified',realFailover:'not-qualified'});
 save('phase393a-g38-contract-ledger.json',{revision,...lG38});
 console.log('PHASE393A_G38_PROBES_PASSED');
 stage='phase393a-g39-candidate';
 query(fixture('./phase393a-g39-reception-candidate.sql'));
 stage='phase393a-g39-boundary';
 // Repeat G38 positive/negative paths under the hardened definitions.
 if(query(fixture('./phase393a-g38-boundary-probes.sql'))!=='PHASE393A_G38_PROBES_PASSED')throw Error('G38 regression under G39');
 if(query(fixture('./phase393a-g39-boundary-probes.sql'))!=='PHASE393A_G39_PROBES_PASSED')throw Error('G39 reception boundary failed');
 for(const t of ['phase393a_g38_campaigns','phase393a_g38_segments','phase393a_g38_rechecks','phase393a_g38_campaign_seals','phase393a_g38_witness_requests','phase393a_g38_witness_approvals','phase393a_g38_witness_events'])if(query('SELECT count(*) FROM public.'+t+';')!=='0')throw Error('G39 synthetic data not rolled back');
 stage='phase393a-g39-contracts';
 const mG39=readMetadata(),lG39=criticalLedger(staticContracts,mG38,mG39,catalog);
 if(mG39.rls!==mG39.tableCount||mG39.tableCount!==mG38.tableCount||lG39.critical.remaining!==0||lG39.critical.newlyVisibleColumns!==0)throw Error('G39 contract regression');
 save('phase393a-g39-reception.json',{revision,productionAccess:0,publication:'blocked',scope:'disposable structural qualification',tableCount:mG39.tableCount,rlsTables:mG39.rls,g38Regression:'passed',witnessMirror:'passed',recheckBinding:'passed',roleBoundary:'passed',physicalWorm:'not-qualified',realFailover:'not-qualified'});
 save('phase393a-g39-contract-ledger.json',{revision,...lG39});
 console.log('PHASE393A_G39_PROBES_PASSED');
 stage='phase393a-g44-structure';
 query('BEGIN;\n'+buildG44(catalog)+'\n'+fixture('./phase393a-g44-finance-candidate.sql')+'\nCOMMIT;');
 stage='phase393a-g44-finance';
 if(query(fixture('./phase393a-g44-finance-probes.sql'))!=='PHASE393A_G44_FINANCE_PASSED')throw Error('G44 finance isolation failed');
 for(const table of g44Tables)if(query('SELECT count(*) FROM public.'+table+';')!=='0')throw Error('G44 synthetic rows not rolled back');
 if(query("SELECT bool_or(has_table_privilege(r,'public.event_templates','SELECT,INSERT,UPDATE,DELETE') OR has_any_column_privilege(r,'public.event_templates','SELECT,INSERT,UPDATE,REFERENCES')) FROM unnest(ARRAY['anon','authenticated','service_role']) r;")!=='f')throw Error('G44 template access unexpectedly open');
 stage='phase393a-g44-license-boundary';
 if(query(g30Base.replace(g30Trailer,()=>fixture('./phase393a-g33-license-probes.sql')+fixture('./phase393a-g44-license-boundary.sql')+"\nEND $$;\nROLLBACK;\nSELECT 'PHASE393A_G44_LICENSE_PASSED';"))!=='PHASE393A_G44_LICENSE_PASSED')throw Error('G44 license / passport perimeter failed');
 stage='phase393a-g44-grade-gateway';
 if(query(g32GradeBase.replace(g32GradeTrailer,()=>fixture('./phase393a-g44-grade-gateway.sql')+"\nROLLBACK;\nSELECT 'PHASE393A_G44_GRADE_PASSED';"))!=='PHASE393A_G44_GRADE_PASSED')throw Error('G44 grade gateway failed');
 for(const t of ['phase393a_public_verification_receipts','phase393a_g33_source_windows','phase393a_season_licenses','phase391_grades','phase391_guardians'])if(query('SELECT count(*) FROM public.'+t+';')!=='0')throw Error('G44 protected rows not rolled back');
 stage='phase393a-g44-contracts';
 const mG44=readMetadata(),lG44=criticalLedger(staticContracts,mG39,mG44,catalog);
 if(mG44.rls!==mG44.tableCount||mG44.tableCount!==mG39.tableCount+g44Tables.length||lG44.resolvedObjects!==3||lG44.resolvedOriginalColumns!==2||lG44.critical.remaining!==0||lG44.critical.newlyVisibleColumns!==0)throw Error('G44 structural or critical contract regression '+JSON.stringify({current:lG44.current,critical:lG44.critical}));
 save('phase393a-g44-contract-ledger.json',{revision,...lG44});
 save('phase393a-g44-functional.json',{revision,productionAccess:0,publication:'blocked',scope:'rollback-only-disposable-functional-rehearsal',tableCount:mG44.tableCount,rlsTables:mG44.rls,financeIsolation:'passed',licenseWorkflowAndGateway:'passed',directPassportAndIssuanceDenied:'passed',gradeGatewayAndPrivacy:'passed',syntheticRollback:'passed',current:lG44.current,critical:lG44.critical,frontendFinanceContract:'requires-explicit-club-binding',runtimeCompatibility:'not-qualified',externalAttestation:'not-provided'});
 console.log('PHASE393A_G44_PROBES_PASSED');
 stage='phase393a-g45-candidate';
 query('BEGIN;\n'+buildG45(catalog)+'\n'+fixture('./phase393a-g45-finance-candidate.sql')+'\n'+fixture('./phase393a-g45-club-candidate.sql')+'\nCOMMIT;');
 stage='phase393a-g45-functional';
 if(query(fixture('./phase393a-g45-probes.sql'))!=='PHASE393A_G45_PROBES_PASSED')throw Error('G45 finance, badges or template probes failed');
 for(const t of [...g45Sources.map(x=>x[1].slice(7)),'club_transactions','club_budgets','event_templates','phase393a_g45_finance_journal','phase393a_g45_finance_periods'])if(query('SELECT count(*) FROM public.'+t+';')!=='0')throw Error('G45 synthetic rows not rolled back');
 if(query("SELECT bool_or(has_table_privilege(r,'public.kyorugi_age_weight_templates','SELECT,INSERT,UPDATE,DELETE') OR has_any_column_privilege(r,'public.kyorugi_age_weight_templates','SELECT,INSERT,UPDATE,REFERENCES')) FROM unnest(ARRAY['anon','authenticated','service_role']) r;")!=='f')throw Error('G45 historical category template unexpectedly open');
 stage='phase393a-g451308-postgrest-http';
 await runG451308({bin,dir,socket,run,query,save});
 stage='phase393a-g45-contracts';
 const mG45=readMetadata(),lG45=criticalLedger(staticContracts,mG44,mG45,catalog);
 const reconciled=['table:club_member_badge_designs','table:club_member_access_badges','table:club_member_access_badge_scans','table:kyorugi_age_weight_templates','rpc:ap_check_club_member_access_badge'];
 if(mG45.rls!==mG45.tableCount||mG45.tableCount!==mG44.tableCount+6||lG45.critical.remaining!==0||lG45.critical.newlyVisibleColumns!==0||reconciled.some(name=>!lG45.objects.some(o=>o.name===name&&o.disposition==='structure-present')))throw Error('G45 schema regression '+JSON.stringify({current:lG45.current,critical:lG45.critical}));
 const financeRpcs=['g45_finance_clubs','g45_finance_book','g45_finance_reverse','g45_finance_archive_budget','g45_finance_periods','g45_finance_close'];
 for(const name of financeRpcs){
  const args=JSON.parse(query("SELECT coalesce(to_json(proargnames[1:pronargs])::text,'[]') FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname='"+name+"';"))??[];
  const sites=staticContracts.sites.filter(s=>s.kind==='rpc'&&s.name===name);
  if(!sites.length||sites.some(s=>JSON.stringify(s.rpcArgs)!==JSON.stringify(args.sort())))throw Error('G45 finance RPC argument mismatch '+name);
 }
 save('phase393a-g45-contract-ledger.json',{revision,...lG45});
 save('phase393a-g45-functional.json',{revision,productionAccess:0,publication:'blocked',scope:'rollback-only-disposable-functional-rehearsal',tableCount:mG45.tableCount,rlsTables:mG45.rls,financialJournal:'passed',counterEntries:'passed',periodClosure:'passed',financialScope:'passed',badgePrivacy:'passed',federalTemplates:'passed',rpcContract:'passed',syntheticRollback:'passed',current:lG45.current,critical:lG45.critical,reconciledHistorical:reconciled,runtimeCompatibility:'not-qualified',externalAttestation:'not-provided'});
 console.log('PHASE393A_G45_PROBES_PASSED');
 stage='phase393a-g45-concurrency';
 const g45Actor='393a4500-0000-4000-8000-000000000001',g45Club='393a4500-0000-4000-8000-000000000002',g45League='393a4500-0000-4000-8000-000000000003',g45Fed='393a4500-0000-4000-8000-000000000004';
 const g45ReplayId='393a4500-0000-4000-8000-000000000011',g45ConflictId='393a4500-0000-4000-8000-000000000012',g45CloseId='393a4500-0000-4000-8000-000000000013';
 query(`BEGIN; INSERT INTO public.federations(id,name) VALUES('${g45Fed}','G45 concurrency synthetic');
 INSERT INTO public.ligues(id,name,code,status,federation_id) VALUES('${g45League}','G45 concurrence','G45-RACE-L','actif','${g45Fed}');
 INSERT INTO public.clubs(id,name,code,status,ligue_id) VALUES('${g45Club}','G45 concurrence','G45-RACE-C','actif','${g45League}');
 INSERT INTO auth.users(id) VALUES('${g45Actor}');
 INSERT INTO public.user_profiles(id,email,role,is_active,is_independent_organizer,club_id,ligue_id) VALUES('${g45Actor}','g45-race@synthetic.invalid','club',true,false,'${g45Club}','${g45League}'); COMMIT;`);
 const g45Session=sql=>concurrentSql(`BEGIN; SET LOCAL lock_timeout='5s'; SELECT set_config('fixture.uid','${g45Actor}',true); SET LOCAL ROLE authenticated; ${sql}; SELECT pg_sleep(0.4); COMMIT;`);
 const g45Book=(id,date,amount)=>g45Session(`SELECT public.g45_finance_book('${id}','${g45Club}','${date}','revenu','autre','G45 synthetic',${amount},'confirme',NULL,NULL,NULL)`);
 const replayRace=await Promise.all([g45Book(g45ReplayId,'2025-03-01',100),g45Book(g45ReplayId,'2025-03-01',100)]);
 if(replayRace.some(r=>r.status!==0||!r.out.split('\n').includes(g45ReplayId))||query(`SELECT count(*) FROM public.club_transactions WHERE id='${g45ReplayId}';`)!=='1'||query(`SELECT count(*) FROM public.phase393a_g45_finance_journal WHERE row_id='${g45ReplayId}';`)!=='1')throw Error('G45 concurrent exact replay failed');
 const conflictRace=await Promise.all([g45Book(g45ConflictId,'2025-03-01',100),g45Book(g45ConflictId,'2025-03-01',101)]);
 if(conflictRace.filter(r=>r.status===0).length!==1||conflictRace.filter(r=>r.status!==0&&r.err.includes('Operation identifier conflict')).length!==1||query(`SELECT count(*) FROM public.phase393a_g45_finance_journal WHERE row_id='${g45ConflictId}';`)!=='1')throw Error('G45 concurrent conflict failed');
 const [posting,closing]=await Promise.all([g45Book(g45CloseId,'2025-04-01',100),g45Session(`SELECT public.g45_finance_close('${g45Club}',2025,4)`)]);
 if(closing.status!==0||(posting.status!==0&&!posting.err.includes('Accounting period is closed'))||query(`SELECT (confirmed_count=(SELECT count(*) FROM public.club_transactions WHERE id='${g45CloseId}') AND income=(SELECT coalesce(sum(amount),0) FROM public.club_transactions WHERE id='${g45CloseId}'))::text FROM public.phase393a_g45_finance_periods WHERE club_id='${g45Club}' AND year=2025 AND month=4;`)!=='true')throw Error('G45 concurrent closure inconsistent');

 // G45.07.02: per-club lock independence, abrupt connection loss and bounded same-club load.
 stage='phase393a-g45-lock-isolation';
 const g45Club2='393a4500-0000-4000-8000-000000000005';
 query("INSERT INTO public.clubs(id,name,code,status,ligue_id) VALUES('"+g45Club2+"','G45 concurrence club B','G45-RACE-C2','actif','"+g45League+"');");
 const g45LockHolder=()=>spawn(join(bin,'psql'),['-X','-h',socket,'-p','17655','-U','fixture_admin','-w','-d','postgres','-qAt','-v','ON_ERROR_STOP=1'],{env,stdio:['pipe','pipe','pipe']});
 const g45WaitMarker=(child,marker)=>new Promise((resolve,reject)=>{
  let seen='';const timer=setTimeout(()=>reject(Error('G45 lock holder marker timeout')),10000);
  child.stdout.on('data',chunk=>{seen+=chunk.toString();if(seen.includes(marker)){clearTimeout(timer);resolve();}});
  child.once('error',e=>{clearTimeout(timer);reject(e);});
  child.once('exit',()=>{clearTimeout(timer);reject(Error('G45 lock holder exited early'));});
 });
 const g45SameKey="hashtextextended('tkd365:g45:finance:"+g45Club+"',0)";
 const g45OtherKey="hashtextextended('tkd365:g45:finance:"+g45Club2+"',0)";
 const g45Owner=g45LockHolder();
 try{
  g45Owner.stdin.write("BEGIN; SELECT tkd23_private.g45_finance_lock('"+g45Club+"'); SELECT 'G45_LOCK_HELD';\n");
  await g45WaitMarker(g45Owner,'G45_LOCK_HELD');
  const lockIsolation=query("SELECT pg_try_advisory_xact_lock("+g45SameKey+")::text||':'||pg_try_advisory_xact_lock("+g45OtherKey+")::text;");
  if(lockIsolation!=='false:true')throw Error('G45 club lock isolation failed: '+lockIsolation);
  await new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>reject(Error('G45 lock holder graceful cleanup timeout')),10000);
   g45Owner.once('close',code=>{clearTimeout(timer);code===0?resolve():reject(Error('G45 lock holder cleanup failed'));});
   g45Owner.stdin.end('ROLLBACK;\n');
  });
 }finally{if(g45Owner.exitCode===null)g45Owner.kill();}
 stage='phase393a-g45-interrupted-lock';
 const g45Interrupted=g45LockHolder();
 try{
  g45Interrupted.stdin.write("BEGIN; SELECT tkd23_private.g45_finance_lock('"+g45Club+"'); SELECT 'G45_INTERRUPTED_LOCK_HELD';\n");
  await g45WaitMarker(g45Interrupted,'G45_INTERRUPTED_LOCK_HELD');
  g45Interrupted.kill('SIGKILL');
  await new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>reject(Error('G45 interrupted backend cleanup timeout')),10000);
   g45Interrupted.once('close',()=>{clearTimeout(timer);resolve();});
  });
  let g45Released=false;
  for(let attempt=0;attempt<50;attempt++){
   if(query("BEGIN; SELECT pg_try_advisory_xact_lock("+g45SameKey+"); ROLLBACK;")==='t'){g45Released=true;break;}
   await new Promise(resolve=>setTimeout(resolve,100));
  }
  if(!g45Released)throw Error('G45 lock not released after abrupt session loss');
 }finally{if(g45Interrupted.exitCode===null)g45Interrupted.kill('SIGKILL');}
 stage='phase393a-g45-bounded-load';
 const g45LoadIds=Array.from({length:8},(_,i)=>'393a4500-0000-4000-8000-'+String(33+i).padStart(12,'0'));
 const g45Load=await Promise.all(g45LoadIds.map(id=>g45Book(id,'2025-05-01',1)));
 if(g45Load.some(r=>r.status!==0)||query("SELECT count(*) FROM public.club_transactions WHERE id IN ("+g45LoadIds.map(id=>"'"+id+"'").join(',')+");")!=='8'||
  query("SELECT count(*) FROM public.phase393a_g45_finance_journal WHERE row_id IN ("+g45LoadIds.map(id=>"'"+id+"'").join(',')+");")!=='8'||
  query("SELECT (coalesce(sum(amount),0)=8)::text FROM public.club_transactions WHERE id IN ("+g45LoadIds.map(id=>"'"+id+"'").join(',')+");")!=='true')throw Error('G45 bounded concurrent finance load inconsistent');
 save('phase393a-g45-concurrency.json',{revision,productionAccess:0,publication:'blocked',scope:'independent-sessions-disposable-cluster',exactReplay:'passed',changedReplay:'passed',closureSerialization:'passed',clubLockIsolation:'passed',interruptedSessionLockRelease:'passed',boundedLoad:'passed',sessionsPerRace:2,boundedLoadSessions:8});
 console.log('PHASE393A_G45_CONCURRENCY_PASSED');

 stage='phase393a-g45-operation-races';
 stage='phase393a-g45-reversal-race';
 const g45ReverseOriginal='393a4500-0000-4000-8000-000000000014';
 const g45OriginalResult=await g45Book(g45ReverseOriginal,'2025-06-01',50);
 if(g45OriginalResult.status!==0)throw Error('G45 reversal source booking failed');
 const g45ReverseCall="SELECT public.g45_finance_reverse('"+g45Club+"','"+g45ReverseOriginal+"','G45 concurrent correction');";
 const g45ReverseRace=await Promise.all([g45Session(g45ReverseCall),g45Session(g45ReverseCall)]);
 const g45LastOutput=r=>r.out.split(String.fromCharCode(10)).filter(Boolean).at(-1)??'';
 const g45ReversalId=g45LastOutput(g45ReverseRace[0]);
 const g45ReverseRows=query("SELECT count(*) FROM public.club_transactions WHERE reversal_of='"+g45ReverseOriginal+"';");
 const g45ReverseAudit=query("SELECT count(*) FROM public.phase393a_g45_finance_journal WHERE row_id IN ('"+g45ReverseOriginal+"','"+g45ReversalId+"');");
 const g45ReverseNet=query("SELECT (coalesce(sum(amount),0)=0)::text FROM public.club_transactions WHERE id IN ('"+g45ReverseOriginal+"','"+g45ReversalId+"');");
 if(g45ReverseRace.some(r=>r.status!==0)||!g45ReversalId||g45LastOutput(g45ReverseRace[1])!==g45ReversalId||g45ReverseRows!=='1'||g45ReverseAudit!=='2'||g45ReverseNet!=='true')
  throw Error('G45 concurrent reversal idempotency failed '+JSON.stringify({statuses:g45ReverseRace.map(r=>r.status),outputs:g45ReverseRace.map(r=>r.out.trim()),reversalId:g45ReversalId,reversalRows:g45ReverseRows,auditRows:g45ReverseAudit,net:g45ReverseNet}));
 stage='phase393a-g45-budget-fixture';
 const g45BudgetId=query("BEGIN;\nSELECT set_config('fixture.uid','"+g45Actor+"',true) AS fixture_uid\n\\gset\nSET LOCAL ROLE authenticated;\nINSERT INTO public.club_budgets(club_id,year,month,label,allocated_amount,created_by) VALUES('"+g45Club+"',2025,6,'G45 concurrent archive',25,'"+g45Actor+"') RETURNING id; COMMIT;");
 if(!/^[0-9a-f-]{36}$/i.test(g45BudgetId))throw Error('G45 synthetic budget fixture creation failed');
 stage='phase393a-g45-budget-archive-race';
 const g45ArchiveCall="SELECT public.g45_finance_archive_budget('"+g45Club+"','"+g45BudgetId+"','G45 concurrent archive');";
 const g45ArchiveRace=await Promise.all([g45Session(g45ArchiveCall),g45Session(g45ArchiveCall)]);
 if(g45ArchiveRace.some(r=>r.status!==0)||g45LastOutput(g45ArchiveRace[0])!==g45BudgetId||g45LastOutput(g45ArchiveRace[1])!==g45BudgetId||
  query("SELECT count(*) FROM public.phase393a_g45_finance_journal WHERE row_id='"+g45BudgetId+"';")!=='2'||
  query("SELECT (archived_at IS NOT NULL)::text FROM public.club_budgets WHERE id='"+g45BudgetId+"';")!=='true')throw Error('G45 concurrent budget archive replay failed');
 save('phase393a-g45-operation-races.json',{revision,productionAccess:0,publication:'blocked',scope:'synthetic-independent-postgresql-sessions',concurrentReversal:'passed',reversalEffects:1,reversalNetAmount:0,concurrentArchiveReplay:'passed',archiveAuditRows:2,sessionsPerRace:2});
 console.log('PHASE393A_G45_OPERATION_RACES_PASSED');

 stage='phase393a-g45-archive-retry-race';
 // Verify the archive metadata compare-and-set with two independent PostgreSQL sessions.
 // This is a disposable fixture for the exact predicate used by the application; it does
 // not claim to exercise Supabase/PostgREST or production RLS.
 const archiveRaceId='393a4500-0000-4000-8000-000000000099';
 const archiveSnapshotAt='2026-12-16T12:00:00.000Z';
 query("CREATE TABLE tkd23_private.phase393a_g45_archive_retry_fixture (id uuid PRIMARY KEY, status text NOT NULL, is_archived boolean, archived_at timestamptz); INSERT INTO tkd23_private.phase393a_g45_archive_retry_fixture(id,status,is_archived,archived_at) VALUES('"+archiveRaceId+"','en cours',false,NULL);");
 const archiveRetryAttempt=()=>concurrentSql("BEGIN; SET LOCAL lock_timeout='5s'; WITH changed AS (UPDATE tkd23_private.phase393a_g45_archive_retry_fixture SET status='terminée',is_archived=true,archived_at='"+archiveSnapshotAt+"'::timestamptz WHERE id='"+archiveRaceId+"' AND (is_archived IS NULL OR is_archived=false) RETURNING id) SELECT coalesce((SELECT id::text FROM changed),'NO_ROW'); SELECT pg_sleep(0.4); COMMIT;");
 const archiveRetryRace=await Promise.all([archiveRetryAttempt(),archiveRetryAttempt()]);
 const archiveRetryOutcomes=archiveRetryRace.flatMap(r=>r.out.split(String.fromCharCode(10)).filter(Boolean));
 if(archiveRetryRace.some(r=>r.status!==0)||archiveRetryOutcomes.filter(v=>v===archiveRaceId).length!==1||archiveRetryOutcomes.filter(v=>v==='NO_ROW').length!==1)
  throw Error('Archive retry compare-and-set concurrency failed '+JSON.stringify({statuses:archiveRetryRace.map(r=>r.status),outcomes:archiveRetryOutcomes,errors:archiveRetryRace.map(r=>r.err)}));
 if(query("SELECT (is_archived AND status='terminée' AND archived_at='"+archiveSnapshotAt+"'::timestamptz)::text FROM tkd23_private.phase393a_g45_archive_retry_fixture WHERE id='"+archiveRaceId+"';")!=='true')
  throw Error('Archive retry did not preserve the exact official snapshot timestamp');
 const archiveReplay=query("WITH changed AS (UPDATE tkd23_private.phase393a_g45_archive_retry_fixture SET status='terminée',is_archived=true,archived_at='"+archiveSnapshotAt+"'::timestamptz WHERE id='"+archiveRaceId+"' AND (is_archived IS NULL OR is_archived=false) RETURNING id) SELECT coalesce((SELECT id::text FROM changed),'NO_ROW');");
 if(archiveReplay!=='NO_ROW'||query("SELECT count(*) FROM tkd23_private.phase393a_g45_archive_retry_fixture WHERE id='"+archiveRaceId+"' AND is_archived=true AND archived_at='"+archiveSnapshotAt+"'::timestamptz;")!=='1')
  throw Error('Archive retry replay was not idempotent');
 query('DROP TABLE tkd23_private.phase393a_g45_archive_retry_fixture;');
 const priorOperationRaceEvidence=JSON.parse(readFileSync(join(output,'phase393a-g45-operation-races.json'),'utf8'));
 save('phase393a-g45-operation-races.json',{...priorOperationRaceEvidence,archiveMetadataRetry:'passed',archiveMetadataRetrySessions:2,archiveMetadataRetryWinnerCount:1,archiveMetadataRetryNoopCount:1,archiveMetadataRetryReplay:'passed'});
 console.log('PHASE393A_G45_ARCHIVE_RETRY_RACE_PASSED');
 stage='phase393a-g45-multiclub-load';
 const g45Actor2='393a4500-0000-4000-8000-000000000006';
 query("BEGIN; INSERT INTO auth.users(id) VALUES('"+g45Actor2+"'); INSERT INTO public.user_profiles(id,email,role,is_active,is_independent_organizer,club_id,ligue_id) VALUES('"+g45Actor2+"','g45-race-club-b@synthetic.invalid','club',true,false,'"+g45Club2+"','"+g45League+"'); COMMIT;");
 const g45SessionFor=(actor,sql)=>concurrentSql("BEGIN; SET LOCAL lock_timeout='5s'; SELECT set_config('fixture.uid','"+actor+"',true); SET LOCAL ROLE authenticated; "+sql+"; SELECT pg_sleep(0.4); COMMIT;");
 const g45BookFor=(actor,club,id,amount)=>g45SessionFor(actor,"SELECT public.g45_finance_book('"+id+"','"+club+"','2025-07-01','revenu','autre','G45 multi-club',"+amount+",'confirme',NULL,NULL,NULL)");
 const g45ClubAIds=Array.from({length:4},(_,i)=>'393a4500-0000-4000-8000-'+String(65+i).padStart(12,'0'));
 const g45ClubBIds=Array.from({length:4},(_,i)=>'393a4500-0000-4000-8000-'+String(69+i).padStart(12,'0'));
 const g45MultiRace=await Promise.all([
  ...g45ClubAIds.map(id=>g45BookFor(g45Actor,g45Club,id,10)),
  ...g45ClubBIds.map(id=>g45BookFor(g45Actor2,g45Club2,id,20))
 ]);
 const g45IdsA=g45ClubAIds.map(id=>"'"+id+"'").join(',');
 const g45IdsB=g45ClubBIds.map(id=>"'"+id+"'").join(',');
 if(g45MultiRace.some(r=>r.status!==0)||
  query("SELECT (count(*)=4 AND sum(amount)=40)::text FROM public.club_transactions WHERE id IN ("+g45IdsA+");")!=='true'||
  query("SELECT (count(*)=4 AND sum(amount)=80)::text FROM public.club_transactions WHERE id IN ("+g45IdsB+");")!=='true'||
  query("SELECT count(*) FROM public.phase393a_g45_finance_journal WHERE row_id IN ("+g45IdsA+");")!=='4'||
  query("SELECT count(*) FROM public.phase393a_g45_finance_journal WHERE row_id IN ("+g45IdsB+");")!=='4')throw Error('G45 concurrent multi-club totals or audit mismatch');
 const g45CrossReadA=await g45SessionFor(g45Actor,"SELECT count(*) FROM public.club_transactions WHERE club_id='"+g45Club2+"'");
 const g45CrossReadB=await g45SessionFor(g45Actor2,"SELECT count(*) FROM public.club_transactions WHERE club_id='"+g45Club+"'");
 const g45CrossWrite=await g45SessionFor(g45Actor,"SELECT public.g45_finance_book('393a4500-0000-4000-8000-000000000073','"+g45Club2+"','2025-07-02','revenu','autre','G45 forbidden cross-club',1,'confirme',NULL,NULL,NULL)");
 if(g45LastOutput(g45CrossReadA)!=='0'||g45LastOutput(g45CrossReadB)!=='0'||g45CrossWrite.status===0||!g45CrossWrite.err.includes('Finance scope denied'))
  throw Error('G45 concurrent cross-club isolation failed');
 save('phase393a-g45-multiclub-concurrency.json',{revision,productionAccess:0,publication:'blocked',scope:'two-clubs-two-actors-independent-postgresql-sessions',clubs:2,actors:2,concurrentBookings:8,clubAIncome:40,clubBIncome:80,clubAJournalRows:4,clubBJournalRows:4,crossClubRead:'denied',crossClubWrite:'denied'});
 console.log('PHASE393A_G45_MULTICLUB_CONCURRENCY_PASSED');

 stage='phase393a-g45-period-close-race';
 const g45CloseBaseline='393a4500-0000-4000-8000-000000000074';
 const g45BaselineResult=await g45Book(g45CloseBaseline,'2025-08-01',10);
 if(g45BaselineResult.status!==0)throw Error('G45 close-race baseline booking failed');
 const g45CloseRaceIds=Array.from({length:5},(_,i)=>'393a4500-0000-4000-8000-'+String(75+i).padStart(12,'0'));
 const g45CloseRace=await Promise.all([
  ...g45CloseRaceIds.map(id=>g45Book(id,'2025-08-01',5)),
  g45Session("SELECT public.g45_finance_close('"+g45Club+"',2025,8)")
 ]);
 const g45CloseResult=g45CloseRace[5],g45PostResults=g45CloseRace.slice(0,5);
 const g45Accepted=g45CloseRaceIds.filter((id,i)=>g45PostResults[i].status===0);
 if(g45CloseResult.status!==0||g45PostResults.some(r=>r.status!==0&&!r.err.includes('Accounting period is closed')))
  throw Error('G45 period close race returned an unexpected result');
 const g45Snapshot=query("SELECT (confirmed_count=(SELECT count(*)::int FROM public.club_transactions WHERE club_id='"+g45Club+"' AND year=2025 AND month=8 AND status='confirme') AND income=(SELECT coalesce(sum(amount),0) FROM public.club_transactions WHERE club_id='"+g45Club+"' AND year=2025 AND month=8 AND status='confirme' AND type IN('cotisation','budget_alloue','revenu','subvention')) AND expense=(SELECT coalesce(sum(amount),0) FROM public.club_transactions WHERE club_id='"+g45Club+"' AND year=2025 AND month=8 AND status='confirme' AND type IN('depense','remboursement')))::text FROM public.phase393a_g45_finance_periods WHERE club_id='"+g45Club+"' AND year=2025 AND month=8;");
 const g45CloseIdsSql=[g45CloseBaseline,...g45Accepted].map(id=>"'"+id+"'").join(',');
 const g45CloseAudit=query("SELECT count(*) FROM public.phase393a_g45_finance_journal WHERE row_id IN ("+g45CloseIdsSql+");");
 const g45PeriodAudit=query("SELECT count(*) FROM public.phase393a_g45_finance_journal WHERE entity='phase393a_g45_finance_periods' AND row_id='2025-8';");
 const g45AfterClose=await g45Book('393a4500-0000-4000-8000-000000000080','2025-08-02',1);
 if(g45Snapshot!=='true'||g45CloseAudit!==String(1+g45Accepted.length)||g45PeriodAudit!=='1'||
  g45AfterClose.status===0||!g45AfterClose.err.includes('Accounting period is closed'))
  throw Error('G45 period close snapshot or post-closure guard mismatch');
 save('phase393a-g45-period-close-race.json',{revision,productionAccess:0,publication:'blocked',scope:'synthetic-same-club-concurrent-posting-and-period-close',competingPostSessions:5,acceptedPosts:g45Accepted.length,rejectedAfterClose:5-g45Accepted.length,snapshotConcordance:'passed',transactionAuditRows:1+g45Accepted.length,periodAuditRows:1,postClosureWrite:'denied'});
 console.log('PHASE393A_G45_PERIOD_CLOSE_RACE_PASSED');









 // Race two fully approved corrections targeting the same normalized number.
 stage='phase393a-g29-concurrency';
 query(fixture('./phase393a-g29-race.sql'));
 const g29Execute=id=>concurrentSql(`BEGIN; SET LOCAL lock_timeout='5s'; SELECT set_config('fixture.uid','393a2900-0000-4000-8000-000000000014',true); SELECT public.phase393a_apply_license_correction('${id}'); SELECT pg_sleep(1); COMMIT;`);
 const g29Cases=['393a2900-0000-4000-8000-000000000031','393a2900-0000-4000-8000-000000000032'];
 const g29Race=await Promise.all(g29Cases.map(g29Execute));
 if(g29Race.filter(x=>x.status===0).length!==1||g29Race.filter(x=>x.status!==0&&x.err.includes('Correction number collision or retired number')).length!==1||
 query("SELECT count(*) FROM public.phase393a_license_correction_effects WHERE case_id IN ('393a2900-0000-4000-8000-000000000031','393a2900-0000-4000-8000-000000000032');")!=='1'||
 query("SELECT count(*) FROM public.athletes WHERE license_no='P393-G29-RACE-NEW';")!=='1'||
 query("SELECT count(*) FROM public.athletes WHERE license_no IN ('P393-G29-RACE-OLD-1','P393-G29-RACE-OLD-2');")!=='1')throw Error('G29 concurrent correction uniqueness failed');
 const g29Winner=g29Cases[g29Race.findIndex(x=>x.status===0)];
 const g29Replay=await Promise.all([g29Execute(g29Winner),g29Execute(g29Winner)]);
 if(g29Replay.some(x=>x.status!==0)||query("SELECT count(*) FROM public.phase393a_license_correction_effects WHERE case_id='"+g29Winner+"';")!=='1')throw Error('G29 concurrent replay failed');
 save('phase393a-g29-concurrency.json',{revision,sessions:2,competingCorrections:2,applied:1,rejected:1,replayEffects:1,productionAccess:0});
 console.log('PHASE393A_G29_CONCURRENT_CORRECTIONS_PASSED'); 
 stage='phase393a-g30-concurrency';
 const g30Loser=g29Cases.find(id=>id!==g29Winner),g30Cancellation='393a2900-0000-4000-8000-000000000041';
 query(`BEGIN; SELECT set_config('fixture.uid','393a2900-0000-4000-8000-000000000013',true); INSERT INTO public.phase393a_license_cancellation_requests(id,case_id,reason,evidence_sha256) VALUES('${g30Cancellation}','${g30Loser}','Concurrent review',repeat('d',64)); COMMIT;`);
 const g30Decide=()=>concurrentSql(`BEGIN; SET LOCAL lock_timeout='5s'; SELECT set_config('fixture.uid','393a2900-0000-4000-8000-000000000014',true); INSERT INTO public.phase393a_license_cancellation_decisions(cancellation_id,decision,reason) VALUES('${g30Cancellation}','approved','Independent review'); SELECT pg_sleep(1); COMMIT;`);
 const g30Race=await Promise.all([g30Decide(),g30Decide()]);
 if(g30Race.filter(x=>x.status===0).length!==1||g30Race.filter(x=>x.status!==0&&x.err.includes('Cancellation no longer open')).length!==1||query("SELECT status FROM public.phase393a_license_correction_status WHERE case_id='"+g30Loser+"';")!=='cancelled'||query("SELECT count(*) FROM public.phase393a_license_cancellation_decisions WHERE cancellation_id='"+g30Cancellation+"';")!=='1'||query("SELECT count(*) FROM public.phase393a_license_correction_effects WHERE case_id='"+g30Loser+"';")!=='0')throw Error('G30 concurrent cancellation failed');
 save('phase393a-g30-concurrency.json',{revision,sessions:2,decisions:1,cancelled:1,appliedEffects:0,productionAccess:0});
 console.log('PHASE393A_G30_CONCURRENT_CANCELLATION_PASSED');
 stage='phase393a-g31-concurrency';
 const g31Case='393a2900-0000-4000-8000-000000000051',g31Third='393a2900-0000-4000-8000-000000000015';
 query(`BEGIN;
 INSERT INTO auth.users(id) VALUES('${g31Third}');
 INSERT INTO public.user_profiles(id,email,role,is_active,is_independent_organizer) VALUES('${g31Third}','g31-race@test.invalid','federation',true,false);
 INSERT INTO public.phase393a_federal_authority(actor_id,federation_id) VALUES('${g31Third}','393a2900-0000-4000-8000-000000000001');
 INSERT INTO public.phase393a_license_history(athlete_id,previous_license,observed_license) SELECT id,'P393-G31-RACE-SHARED',license_no FROM public.athletes WHERE id IN ('393a2900-0000-4000-8000-000000000021','393a2900-0000-4000-8000-000000000022');
 SELECT set_config('fixture.uid','393a2900-0000-4000-8000-000000000013',true);
 INSERT INTO public.phase393a_identity_reconciliation_cases(id,federation_id,source_id,canonical_id,action,alias_key,reason,evidence_sha256) VALUES('${g31Case}','393a2900-0000-4000-8000-000000000001','393a2900-0000-4000-8000-000000000021','393a2900-0000-4000-8000-000000000022','distinct_persons','p393-g31-race-shared','Synthetic evidence',repeat('d',64));
 SELECT set_config('fixture.uid','393a2900-0000-4000-8000-000000000014',true);
 INSERT INTO public.phase393a_identity_reconciliation_decisions(case_id,step,decision,reason) VALUES('${g31Case}','review','approved','Reviewed evidence'); COMMIT;`);
 const g31Final=()=>concurrentSql(`BEGIN; SET LOCAL lock_timeout='5s'; SELECT set_config('fixture.uid','${g31Third}',true); INSERT INTO public.phase393a_identity_reconciliation_decisions(case_id,step,decision,reason) VALUES('${g31Case}','final','approved','Independent final proof'); SELECT pg_sleep(1); COMMIT;`);
 const g31Race=await Promise.all([g31Final(),g31Final()]);
 if(g31Race.filter(x=>x.status===0).length!==1||g31Race.filter(x=>x.status!==0&&x.err.includes('Independent reconciliation actor required')).length!==1||query("SELECT count(*) FROM public.phase393a_verified_identity_reconciliations WHERE case_id='"+g31Case+"';")!=='1'||query("SELECT count(*) FROM public.phase393a_identity_reconciliation_decisions WHERE case_id='"+g31Case+"';")!=='2')throw Error('G31 concurrent final approval failed');
 save('phase393a-g31-concurrency.json',{revision,sessions:2,finalDecisions:1,effects:1,productionAccess:0});
 console.log('PHASE393A_G31_CONCURRENT_RECONCILIATION_PASSED');


 stage='phase393a-concurrency';
 // A real competing unique-key insertion in the closed admission ledger.
 // This tests the database uniqueness primitive, not the full dispatcher.
 query(`INSERT INTO public.federations(id,name) VALUES('393a0000-0000-4000-8000-000000000001','Concurrency fixture');
 INSERT INTO public.ligues(id,name,code,status,federation_id) VALUES('393a0000-0000-4000-8000-000000000002','Concurrency L','P393-CL','actif','393a0000-0000-4000-8000-000000000001');
 INSERT INTO public.clubs(id,name,code,status,ligue_id) VALUES('393a0000-0000-4000-8000-000000000003','Concurrency C','P393-CC','actif','393a0000-0000-4000-8000-000000000002');
 INSERT INTO auth.users(id) VALUES('393a0000-0000-4000-8000-000000000004');`);
 const insertAdmission=`INSERT INTO public.phase393a_deferred_admissions(actor_id,operation_id,club_id,ligue_id,observed_epoch,payload_sha256) VALUES('393a0000-0000-4000-8000-000000000004','393a0000-0000-4000-8000-000000000005','393a0000-0000-4000-8000-000000000003','393a0000-0000-4000-8000-000000000002',0,repeat('a',64)) ON CONFLICT(actor_id,operation_id) DO NOTHING RETURNING 'inserted';`;
 const race=await Promise.all([concurrentSql("BEGIN; SET LOCAL lock_timeout='5s'; "+insertAdmission+" SELECT pg_sleep(1); COMMIT;"),concurrentSql("BEGIN; SET LOCAL lock_timeout='5s'; "+insertAdmission+" SELECT pg_sleep(1); COMMIT;")]);
 if(race.some(x=>x.status!==0)||race.filter(x=>x.out.includes('inserted')).length!==1||query("SELECT count(*) FROM public.phase393a_deferred_admissions WHERE operation_id='393a0000-0000-4000-8000-000000000005';")!=='1')throw Error('Concurrent admission uniqueness failed');
 save('phase393a-concurrency.json',{revision,sessions:2,insertions:1,scope:'admission unique key only',productionAccess:0});
 console.log('PHASE393A_CONCURRENT_ADMISSION_PASSED');

 console.log('PHASE393A_PROBES_PASSED '+JSON.stringify({revision,tableCount:m393a.tableCount,rlsTables:m393a.rls,columns:m393a.columns,enums:m393a.enums,current:l393a.current,critical:l393a.critical,resolvedObjects:l393a.resolvedObjects,resolvedOriginalColumns:l393a.resolvedOriginalColumns}));


}finally{
 try{if(started||existsSync(join(data,'postmaster.pid')))run('pg_ctl',['-D',data,'-m','fast','-w','-t','15','stop']);}
 finally{rmSync(dir,{recursive:true,force:true});}
}
if(!phase392Summary||!phase391Summary||!phase39Summary||!phase389Summary||!phase388Summary||!phase387Summary||!phase386Summary||!phase385Summary||!phase384Summary||!phase383Summary||!phase382Summary||!phase381Summary||!phase38Summary||!phase376Summary||!phase375Summary||!phase374Summary||!phase373Summary||!phase372Summary||!phase37Summary||report.status!=='partial-business-reconstructed'||existsSync(dir))throw Error('No completed local proof');
report.disposableClusterDestroyed=true;save('phase36-business-rehearsal.json',report);
console.log('PHASE36_PARTIAL_BUSINESS_REHEARSAL_PASSED '+JSON.stringify(report));

phase37Summary.disposableClusterDestroyed=true;save('phase37-reconciliation.json',phase37Summary);
console.log('PHASE37_RECONCILIATION_PASSED '+JSON.stringify(phase37Summary));

phase372Summary.disposableClusterDestroyed=true;save('phase372-reconciliation.json',phase372Summary);
console.log('PHASE372_CRITICAL_RECONCILIATION_PASSED '+JSON.stringify(phase372Summary));

phase373Summary.disposableClusterDestroyed=true;save('phase373-reconciliation.json',phase373Summary);
console.log('PHASE373_SCORING_RECONCILIATION_PASSED '+JSON.stringify(phase373Summary));

phase374Summary.disposableClusterDestroyed=true;save('phase374-reconciliation.json',phase374Summary);
console.log('PHASE374_OFFICIAL_RECONCILIATION_PASSED '+JSON.stringify(phase374Summary));

phase375Summary.disposableClusterDestroyed=true;save('phase375-reconciliation.json',phase375Summary);
console.log('PHASE375_NOTIFICATION_ARCHIVE_RECONCILIATION_PASSED '+JSON.stringify(phase375Summary));

phase376Summary.disposableClusterDestroyed=true;save('phase376-reconciliation.json',phase376Summary);
console.log('PHASE376_AUTOMATION_RECONCILIATION_PASSED '+JSON.stringify(phase376Summary));

phase38Summary.disposableClusterDestroyed=true;save('phase38-reconciliation.json',phase38Summary);
console.log('PHASE38_TOURNAMENT_RECONCILIATION_PASSED '+JSON.stringify(phase38Summary));

phase381Summary.disposableClusterDestroyed=true;save('phase381-reconciliation.json',phase381Summary);
console.log('PHASE381_RECONCILIATION_PASSED '+JSON.stringify(phase381Summary));

phase382Summary.disposableClusterDestroyed=true;save('phase382-reconciliation.json',phase382Summary);
console.log('PHASE382_RECONCILIATION_PASSED '+JSON.stringify(phase382Summary));

phase383Summary.disposableClusterDestroyed=true;save('phase383-reconciliation.json',phase383Summary);
console.log('PHASE383_RECONCILIATION_PASSED '+JSON.stringify(phase383Summary));

phase384Summary.disposableClusterDestroyed=true;save('phase384-reconciliation.json',phase384Summary);
console.log('PHASE384_RECONCILIATION_PASSED '+JSON.stringify(phase384Summary));

phase385Summary.disposableClusterDestroyed=true;save('phase385-reconciliation.json',phase385Summary);
console.log('PHASE385_RECONCILIATION_PASSED '+JSON.stringify(phase385Summary));

phase386Summary.disposableClusterDestroyed=true;save('phase386-federal-rankings.json',phase386Summary);
console.log('PHASE386_FEDERAL_RANKINGS_PASSED '+JSON.stringify(phase386Summary));

phase387Summary.disposableClusterDestroyed=true;save('phase387-reconciliation.json',phase387Summary);
console.log('PHASE387_RECONCILIATION_PASSED '+JSON.stringify(phase387Summary));

phase388Summary.disposableClusterDestroyed=true;save('phase388-postpublication.json',phase388Summary);
console.log('PHASE388_POSTPUBLICATION_PASSED '+JSON.stringify(phase388Summary));

phase389Summary.disposableClusterDestroyed=true;save('phase389-versioned-awards.json',phase389Summary);
console.log('PHASE389_VERSIONED_AWARDS_PASSED '+JSON.stringify(phase389Summary));

phase39Summary.disposableClusterDestroyed=true;save('phase39-institutional.json',phase39Summary);
console.log('PHASE39_INSTITUTIONAL_PASSED '+JSON.stringify(phase39Summary));

phase391Summary.disposableClusterDestroyed=true;save('phase391-grade-passport.json',phase391Summary);
console.log('PHASE391_GRADE_PASSPORT_PASSED '+JSON.stringify(phase391Summary));

phase392Summary.disposableClusterDestroyed=true;save('phase392-passport-trust.json',phase392Summary);
console.log('PHASE392_PASSPORT_TRUST_PASSED '+JSON.stringify(phase392Summary));
