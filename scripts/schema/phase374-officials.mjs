import {readFile} from 'node:fs/promises';
import {extensionManifest,buildBusinessStructure} from './phase36-build.mjs';
import {phase37Manifest} from './phase37-reconciliation.mjs';
import {phase372Manifest} from './phase372-critical.mjs';
import {phase373Manifest,buildPhase373} from './phase373-scoring.mjs';
import {sha256} from '../release/candidate-sql-inventory.mjs';
import {splitSql} from './source-catalog.mjs';
export const phase374Manifest=()=>readFile(new URL('./phase374-structure.json',import.meta.url),'utf8').then(JSON.parse);
const entries=['public.exam_pass_fail_decision','public.exam_candidate_round_aggregates','public.exam_final_rankings'];
const functions=['public.recompute_exam_round_aggregate','public.save_exam_candidate_round_scores','public.ap_promote_one_club_activity_waitlisted','public.cancel_club_event_registration','public.get_my_public_club_activity_registrations'];
const columns=['public.competition_brackets.red_score','public.competition_brackets.blue_score','public.competition_workflow_notifications.emails_sent','public.competition_workflow_notifications.triggered_at','public.competition_workflow_notifications.triggered_by','public.event_registrations.athlete_email','public.match_scores.competition_id'].sort();
export async function buildPhase374(catalog,m){
 const ext=await extensionManifest(),a=await phase37Manifest(),b=await phase372Manifest(),c=await phase373Manifest(),prior=await buildPhase373(catalog);
 m??=await phase374Manifest();
 if(m.schema!==1||m.scope!=='reviewed-phase374-local-fixture'||JSON.stringify(m.entries?.map(e=>e.object))!==JSON.stringify(entries)||JSON.stringify(m.functions?.map(e=>e.object))!==JSON.stringify(functions)||JSON.stringify(m.extracts?.map(e=>e.object).sort())!==JSON.stringify(columns))throw Error('Phase374 manifest refused');
 const source=(e,kind,object=e.object)=>{
  const s=catalog.statements.get(e.path+':'+e.sha256);
  if(!s||s.kind!==kind||s.object!==object||s.variant!=='unspecified'||sha256(s.sql)!==e.sha256||splitSql(s.sql).length!==1)throw Error('Phase374 provenance denied');
  return s;
 };
 const expanded=await buildBusinessStructure(catalog,{...ext,entries:[...ext.entries,...a.entries,...b.entries,...c.entries,...m.entries]});
 const addedTables=expanded.tableNames.filter(t=>!prior.tableNames.includes(t));
 if(addedTables.length!==2)throw Error('Unexpected new tables');
 const ddl=m.entries.map(e=>source(e,e.kind).sql);
 // Extract only literal individual ADD COLUMN statements from pinned historical DO blocks.
 // The containing executable DO is never replayed.
 const extracted=m.extracts.map(e=>{
   const s=source(e,'opaque-do',null);
   const match=/^ALTER TABLE public\.([a-z_]+)\s+ADD COLUMN (?:IF NOT EXISTS )?([a-z_]+)\s+(?:INTEGER DEFAULT NULL|INT NOT NULL DEFAULT 0|TIMESTAMPTZ DEFAULT now\(\)|UUID REFERENCES auth\.users\(id\) ON DELETE SET NULL|TEXT|uuid REFERENCES public\.competitions\(id\) ON DELETE CASCADE);$/.exec(e.sql);
   if(!match||e.object!=='public.'+match[1]+'.'+match[2]||!s.sql.includes(e.sql)||splitSql(e.sql).length!==1)throw Error('Phase374 extraction denied');
   return e.sql;
 });
 const lockdown=addedTables.map(t=>'ALTER TABLE '+t+' ENABLE ROW LEVEL SECURITY;\nREVOKE ALL ON TABLE '+t+' FROM PUBLIC,anon,authenticated,service_role;');
 return {sql:[...ddl,...extracted,...lockdown].join('\n'),rpcSql:m.functions.map(e=>source(e,'function').sql).join('\n'),tableNames:expanded.tableNames,addedTables,enumCount:expanded.enumCount+2,extracted:extracted.length};
}
