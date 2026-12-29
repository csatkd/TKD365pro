import {readFile} from 'node:fs/promises';
import {extensionManifest,buildBusinessStructure} from './phase36-build.mjs';
import {phase37Manifest} from './phase37-reconciliation.mjs';
import {phase372Manifest} from './phase372-critical.mjs';
import {phase373Manifest} from './phase373-scoring.mjs';
import {phase374Manifest,buildPhase374} from './phase374-officials.mjs';
import {sha256} from '../release/candidate-sql-inventory.mjs';
import {splitSql} from './source-catalog.mjs';
export const phase38Manifest=()=>readFile(new URL('./phase38-structure.json',import.meta.url),'utf8').then(JSON.parse);
const types='approval_status dispute_status dispute_type vote_decision bracket_config_status seeding_algorithm bracket_format pool_status round_type ring_assignment_status director_approval_status tournament_match_status'.split(' ').map(x=>'public.'+x);
const tables='competition_attendance athlete_belt_history athlete_club_transfers athlete_milestones bout_events bracket_approval_requests bracket_approval_votes bracket_configs bracket_disputes bracket_editor_placements bracket_pools bracket_pool_seeds bracket_round_configs competition_outcomes bracket_progressions bracket_ring_assignments bracket_match_order competition_roster_imports director_results_approvals event_athlete_assignments event_checkins post_match_feedback tournament_match_calendar match_official_assignments'.split(' ').map(x=>'public.'+x).sort();
const columns='athlete_weigh_ins.auto_assigned_category_name athlete_weigh_ins.auto_assignment_status competition_brackets.publication_status competition_brackets.published_at competition_brackets.published_by competition_brackets.approval_request_id competition_brackets.winner_side competition_categories.current_participants competition_categories.weight_class competitions.participants_count competitions.entry_fee clubs.district clubs.capacity_quota clubs.city clubs.president_name clubs.coach_name clubs.website clubs.founded_year notifications.is_archived athletes.national_ranking athletes.bio athletes.email event_checkins.holder_role'.split(' ').map(x=>'public.'+x).sort();
const same=(x,y)=>JSON.stringify(x)===JSON.stringify(y);
const normal=x=>x.replace(/\s+/g,' ').trim();
export async function buildPhase38(catalog,m){
 const extension=await extensionManifest(),a=await phase37Manifest(),b=await phase372Manifest(),c=await phase373Manifest(),d=await phase374Manifest(),prior=await buildPhase374(catalog);
 m??=await phase38Manifest();
 if(m.schema!==1||m.scope!=='reviewed-phase38-local-fixture'||!Array.isArray(m.entries)||m.entries.some(e=>!['type','table'].includes(e.kind))||!same(m.entries.filter(e=>e.kind==='type').map(e=>e.object),types)||!same(m.entries.filter(e=>e.kind==='table').map(e=>e.object).sort(),tables)||!same(m.columns?.map(e=>e.object).sort(),columns))throw Error('Phase38 manifest refused');
 const source=e=>{const s=catalog.statements.get(e.path+':'+e.sha256);if(!s||s.kind!==e.kind||s.variant!=='unspecified'||sha256(s.sql)!==e.sha256||splitSql(s.sql).length!==1)throw Error('Phase38 provenance denied');return s;};
 const expanded=await buildBusinessStructure(catalog,{...extension,entries:[...extension.entries,...a.entries,...b.entries,...c.entries,...d.entries,...m.entries]});
 const added=expanded.tableNames.filter(t=>!prior.tableNames.includes(t));
 if(!same(added.sort(),tables))throw Error('Phase38 unexpected table');
 const ddl=m.entries.map(e=>{const s=source(e);if(s.object!==e.object)throw Error('Phase38 wrong object');return s.sql;});
 const extracts=m.columns.map(e=>{
  const s=source(e), match=/^ALTER TABLE public\.([a-z_]+) ADD COLUMN IF NOT EXISTS ([a-z_]+) ([\s\S]+);$/.exec(e.sql);
  if(!match||e.object!=='public.'+match[1]+'.'+match[2]||splitSql(e.sql).length!==1||!['alter-table','opaque-do'].includes(e.kind)||/\b(?:DROP|DISABLE|REVOKE|GRANT|DELETE|INSERT|UPDATE|TRUNCATE|EXECUTE)\b/i.test(match[3].replace(/ON DELETE SET NULL/g,'')))throw Error('Phase38 extract refused');
  const raw=normal(s.sql).replace(/ADD COLUMN IF NOT EXISTS /gi,'ADD COLUMN ');
  const fragment='ADD COLUMN '+match[2]+' '+normal(match[3]);
  const prefix=e.kind==='opaque-do'?'ALTER TABLE public.'+match[1]+' ':'';
  if(e.kind==='alter-table'&&s.object!=='public.'+match[1])throw Error('Phase38 wrong table');
  if(!raw.includes(prefix+fragment+',')&&!raw.includes(prefix+fragment+';'))throw Error('Phase38 source fragment not found');
  return e.sql;
 });
 // Extract the exact role constraint without executing the historical DO block.
 const roleSource=source({path:'supabase/fixes/20261216_extend_event_checkins_for_badge_holders.sql',sha256:'0c5db11beb4e9bec6ffdb25454b668285d1c637765a4ab3e1dcc4d85a19b07e2',kind:'opaque-do'});
 const roleCheck="ALTER TABLE public.event_checkins ADD CONSTRAINT event_checkins_holder_role_check CHECK (holder_role IN ('athlete', 'coach', 'officiel'));";
 if(!normal(roleSource.sql).includes(roleCheck)||splitSql(roleCheck).length!==1)throw Error('Event role constraint provenance denied');
 const lockdown=added.map(t=>'ALTER TABLE '+t+' ENABLE ROW LEVEL SECURITY;\nREVOKE ALL ON '+t+' FROM PUBLIC,anon,authenticated,service_role;');
 return {sql:[...ddl,...extracts,roleCheck,...lockdown].join('\n'),addedTables:added,enumCount:types.length,columns:extracts.length};
}
