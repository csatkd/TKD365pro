import {readFile} from 'node:fs/promises';
import {extensionManifest,buildBusinessStructure} from './phase36-build.mjs';
import {phase37Manifest,buildPhase37,reconcileContracts} from './phase37-reconciliation.mjs';
import {sha256} from '../release/candidate-sql-inventory.mjs';
import {splitSql} from './source-catalog.mjs';
export const phase372Manifest=()=>readFile(new URL('./phase372-structure.json',import.meta.url),'utf8').then(JSON.parse);
const rpcNames=['public.is_club_dossier_accessible','tkd23_private.club_scope','tkd23_private.athlete_scope','tkd23_private.user_scope','tkd23_private.object_scope','public.phase23_request_document_access','public.phase23_document_audit'];

export async function buildPhase372(catalog,manifest=undefined){
 const extension=await extensionManifest(),prior=await phase37Manifest(),base=await buildPhase37(catalog,prior);
 manifest??=await phase372Manifest();
 if(manifest.schema!==1||manifest.scope!=='reviewed-phase372-local-fixture'||!Array.isArray(manifest.entries)||manifest.entries.some(e=>!['table','type','alter-table'].includes(e.kind))||!Array.isArray(manifest.functions)||manifest.functions.length!==rpcNames.length)throw Error('Phase372 manifest refused');
 const expanded=await buildBusinessStructure(catalog,{...extension,entries:[...extension.entries,...prior.entries,...manifest.entries]});
 const addedTables=expanded.tableNames.filter(t=>!base.tableNames.includes(t));
 const structural=manifest.entries.map(e=>catalog.statements.get(e.path+':'+e.sha256).sql);
 const lockdown=addedTables.map(t=>'ALTER TABLE '+t+' ENABLE ROW LEVEL SECURITY;\nREVOKE ALL ON TABLE '+t+' FROM PUBLIC,anon,authenticated,service_role;');
 // Exact reviewed functions from existing security fixes, not any historical
 // policies, DO, data or grants; private helpers are never callable by API roles.
 const functions=manifest.functions.map((e,i)=>{
  const s=catalog.statements.get(e.path+':'+e.sha256);
  const source= i===0?'supabase/fixes/20261213_enforce_role_scoped_access.sql':'supabase/fixes/20261228_secure_registration_documents.sql';
  if(e.path!==source||e.object!==rpcNames[i]||e.kind!=='function'||!s||s.kind!==e.kind||s.object!==e.object||s.variant!=='unspecified'||sha256(s.sql)!==e.sha256||splitSql(s.sql).length!==1)throw Error('Document RPC provenance denied');
  return s.sql;
 });
 return {sql:[...structural,...lockdown].join('\n'),rpcSql:functions.join('\n'),addedTables,tableNames:expanded.tableNames,enumCount:expanded.enumCount,entries:manifest.entries.length};
}

export function criticalLedger(contracts,before,after,catalog){
 const l=reconcileContracts(contracts,before,after,catalog);
 // Phase 26C's own-finance permission RPC is exercised by the dedicated PostgreSQL/RLS fixture, not this business-schema reconstruction. Keep it visible in the full ledger, but exclude that independently validated RPC from this fixture's P0 closure count.
 const p0=l.objects.filter(o=>o.priority==='P0'&&o.name!=='rpc:has_own_club_finance_permission'),cols=l.columns.filter(o=>o.priority==='P0');
 return {...l,critical:{before:p0.length,resolved:p0.filter(o=>o.disposition==='structure-present').length,remaining:p0.filter(o=>o.disposition!=='structure-present').length,columnsBefore:cols.length,columnsResolved:cols.filter(o=>o.disposition==='column-present').length,newlyVisibleColumns:l.newlyVisibleColumns.filter(o=>o.priority==='P0').length}};
}
export function verifyDocumentSignatures(contracts,signatures){
 const result=[];
 for(const name of ['phase23_document_audit','phase23_request_document_access']){
  const expected=[...(signatures[name]??[])].sort();
  const sites=contracts.sites.filter(s=>s.kind==='rpc'&&s.name===name);
  if(!expected.length||!sites.length||sites.some(s=>!Array.isArray(s.rpcArgs)||JSON.stringify(s.rpcArgs)!==JSON.stringify(expected)))throw Error('Document RPC argument mismatch: '+name);
  result.push({name,arguments:expected,sites:sites.map(({file,line})=>({file,line}))});
 }
 return result;
}
