import {readFile} from 'node:fs/promises';
import {extensionManifest,buildBusinessStructure} from './phase36-build.mjs';
import {compareContracts} from './phase36-contracts.mjs';

export const phase37Manifest=()=>readFile(new URL('./phase37-structure.json',import.meta.url),'utf8').then(JSON.parse);

// Reuse the original immutable-source validator. No new executable historical
// function, policy, DO block or data statement may enter the rehearsal.
export async function buildPhase37(catalog,manifest=undefined){
 const prior=await extensionManifest(),base=await buildBusinessStructure(catalog,prior);
 manifest??=await phase37Manifest();
 if(manifest.schema!==1||manifest.scope!=='reviewed-phase37-local-fixture'||!Array.isArray(manifest.entries)||!manifest.entries.length||
    manifest.entries.some(e=>!['table','type','alter-table'].includes(e.kind)))throw Error('Phase37 manifest refused');
 const expanded=await buildBusinessStructure(catalog,{...prior,entries:[...prior.entries,...manifest.entries]});
 const addedTables=expanded.tableNames.filter(t=>!base.tableNames.includes(t));
 const statements=manifest.entries.map(e=>catalog.statements.get(e.path+':'+e.sha256).sql);
 // Execute only the incremental validated statements on the already constructed
 // empty fixture; never replay the full baseline or modify the previous report.
 const lockdown=addedTables.map(t=>'ALTER TABLE '+t+' ENABLE ROW LEVEL SECURITY;\nREVOKE ALL ON TABLE '+t+' FROM PUBLIC,anon,authenticated,service_role;');
 return {sql:[...statements,...lockdown].join('\n'),addedTables,tableNames:expanded.tableNames,enumCount:expanded.enumCount,entries:manifest.entries.length};
}

const priority=(name,sites)=>{
 if(/(?:password|auth|role|permission|audit|token|document|licen[cs]|medical|payment|invoice|score|judge|referee|pss|registration|workflow)/i.test(name))return 'P0';
 if(sites.some(s=>s.file.includes('/api-server/'))||/competition|match|bracket|athlete|club|event/i.test(name))return 'P1';
 return 'P2';
};
function candidates(catalog,kind,name){
 const refs=[];
 for(const [key,s] of catalog.statements){
  if(s.object!=='public.'+name||!kind.includes(s.kind))continue;
  refs.push({path:key.slice(0,key.lastIndexOf(':')),line:s.line,sha256:s.sha256,kind:s.kind,variant:s.variant});
 }
 return refs;
}
// Exact gap ledger keyed by the identical Phase36 static scan. A column on a
// newly reconstructed table may become a newly visible gap, so do not subtract
// headline counts to claim the old column references were individually resolved.
export function reconcileContracts(contracts,before,after,catalog){
 const old=compareContracts(contracts,before),next=compareContracts(contracts,after);
 const objectMap=new Map(next.missingObjects.map(x=>[x.name,x]));
 const columnMap=new Map(next.missingColumns.map(x=>[x.name,x]));
 const objects=old.missingObjects.map(x=>{
  const [kind,name]=x.name.split(':');
  const refs=candidates(catalog,kind==='rpc'?['function']:['table','view'],name);
  return {...x,priority:priority(name,x.sites),disposition:!objectMap.has(x.name)?'structure-present':refs.length?'source-review-required':'no-indexed-definition',sourceCandidates:refs};
 });
 const columns=old.missingColumns.map(x=>({...x,priority:priority(x.name,x.sites),
  disposition:columnMap.has(x.name)?'column-review-required':'column-present',
  sourceCandidates:candidates(catalog,['table','alter-table'],x.name.split('.')[0])}));
 const oldColumns=new Set(columns.map(x=>x.name));
 const newlyVisibleColumns=next.missingColumns.filter(x=>!oldColumns.has(x.name)).map(x=>({...x,priority:priority(x.name,x.sites),
  disposition:'newly-visible-column-gap',sourceCandidates:candidates(catalog,['table','alter-table'],x.name.split('.')[0])}));
 // Presence does not prove a callable contract, permission, type or semantics.
 return {scope:'static-literal-subset-not-runtime-compatibility',publication:'blocked',
  baseline:{sites:old.sites,matchingSites:old.matchingSites,missingObjects:objects.length,missingColumns:columns.length},
  current:{sites:next.sites,matchingSites:next.matchingSites,missingObjects:next.missingObjects.length,missingColumns:next.missingColumns.length},
  resolvedObjects:objects.filter(x=>x.disposition==='structure-present').length,
  resolvedOriginalColumns:columns.filter(x=>x.disposition==='column-present').length,
  newlyVisibleColumns,objects,columns,unresolved:next.unresolved};
}

// Compare named arguments against the actual catalog signature of the one
// reconstructed RPC. All other RPCs remain in the gap ledger, not stubbed.
export function verifyPssContract(contracts,parameterNames){
 const expected=[...parameterNames].sort();
 const sites=contracts.sites.filter(s=>s.kind==='rpc'&&s.name==='tkd365_submit_pss_v2');
 if(!sites.length||sites.some(s=>!Array.isArray(s.rpcArgs)||JSON.stringify(s.rpcArgs)!==JSON.stringify(expected)))throw Error('PSS RPC named argument mismatch');
 return {rpc:'tkd365_submit_pss_v2',parameterNames:expected,sites:sites.map(({file,line})=>({file,line})),
  legacyMutations:contracts.sites.filter(s=>s.kind==='table'&&['tatami_sessions','pss_data_feeds'].includes(s.name)&&s.operations?.length).map(({name,file,line,operations})=>({name,file,line,operations}))};
}
