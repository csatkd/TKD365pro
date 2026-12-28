import {readFile} from 'node:fs/promises';
import {extensionManifest,buildBusinessStructure} from './phase36-build.mjs';
import {phase37Manifest} from './phase37-reconciliation.mjs';
import {phase372Manifest,buildPhase372} from './phase372-critical.mjs';
import {sha256} from '../release/candidate-sql-inventory.mjs';
import {splitSql} from './source-catalog.mjs';
export const phase373Manifest=()=>readFile(new URL('./phase373-structure.json',import.meta.url),'utf8').then(JSON.parse);
const table='public.kyorugi_tied_match_workflow';
const views=['public.staff_competition_payment_review','public.v_athlete_registration_tracker','public.v_staff_workload_audit'];
const rpcs=['public.can_score_casse_matches','public.save_casse_round_scores','public.can_manage_poomsae_judge_assignments','public.save_poomsae_judge_panel','public.save_poomsae_judge_panel'];
const types=['public.tied_match_phase','public.arbitre_decision_type'];
export async function buildPhase373(catalog,m){
 const extension=await extensionManifest(),p37=await phase37Manifest(),p372=await phase372Manifest(),prior=await buildPhase372(catalog);
 m??=await phase373Manifest();
 if(m.schema!==1||m.scope!=='reviewed-phase373-local-fixture'||!Array.isArray(m.entries)||m.entries.some(e=>!['table','type','alter-table'].includes(e.kind))||JSON.stringify(m.views?.map(e=>e.object))!==JSON.stringify(views)||JSON.stringify(m.functions?.map(e=>e.object))!==JSON.stringify(rpcs)||JSON.stringify(m.types?.map(e=>e.object))!==JSON.stringify(types))throw Error('Phase373 manifest refused');
 const source=(e,kind,object=e.object)=>{
  const s=catalog.statements.get(e.path+':'+e.sha256);
  if(!s||s.kind!==kind||s.object!==object||s.variant!=='unspecified'||sha256(s.sql)!==e.sha256||splitSql(s.sql).length!==1)throw Error('Phase373 provenance denied');
  return s;
 };
 const enums=m.types.map(e=>{
  const s=source(e,'opaque-do',null),match=s.sql.match(/CREATE TYPE (public\.[a-z_]+) AS ENUM\s*\(\s*('[a-z_]+'(?:\s*,\s*'[a-z_]+')*)\s*\);/);
  if(!match||match[1]!==e.object||splitSql(match[0]).length!==1)throw Error('Phase373 enum extraction denied');
  return match[0];
 });
 const expanded=await buildBusinessStructure(catalog,{...extension,entries:[...extension.entries,...p37.entries,...p372.entries,...m.entries]});
 const addedTables=expanded.tableNames.filter(t=>!prior.tableNames.includes(t));
 if(addedTables.length!==1||addedTables[0]!==table)throw Error('Phase373 unexpected new table');
 const ddl=m.entries.map(e=>source(e,e.kind).sql);
 const viewSql=m.views.map(e=>{
  const s=source(e,'view');
  if(s.dependencies.some(d=>!expanded.tableNames.includes(d)))throw Error('Phase373 view dependency denied');
  return s.sql+'\nALTER VIEW '+e.object+' SET (security_invoker=true);\nREVOKE ALL ON '+e.object+' FROM PUBLIC,anon,authenticated,service_role;';
 });
 const rpcSql=m.functions.map(e=>source(e,'function').sql);
 return {sql:[...enums,...ddl,'ALTER TABLE '+table+' ENABLE ROW LEVEL SECURITY;\nREVOKE ALL ON '+table+' FROM PUBLIC,anon,authenticated,service_role;',...viewSql].join('\n'),rpcSql:rpcSql.join('\n'),addedTables,views,tableNames:expanded.tableNames,enumCount:expanded.enumCount+enums.length,entries:m.entries.length};
}
