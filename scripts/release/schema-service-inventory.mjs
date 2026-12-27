import { readFileSync, lstatSync } from 'node:fs';
import { join } from 'node:path';
import { classifyServiceSql, inventory, verifyLock } from './schema-source-inventory.mjs';

const normalized=name=>name.startsWith('public.')?name.slice(7):name;
export function serviceCoverage(consumers,historical,proposals=[]) {
  const wanted=consumers.entries.filter(e=>e.kind==='rpc'||e.kind==='storage');
  const buckets=wanted.filter(e=>e.kind==='storage').map(e=>e.name);
  const evidence=[...historical.map(f=>({...f,source:'historical'})),...proposals.map(f=>({...f,source:'proposal'}))]
    .map(f=>({path:f.path,source:f.source,...classifyServiceSql(f.content,buckets)}));
  const entries=wanted.map(({kind,name,paths})=>{
    const matches=evidence.flatMap(f=>(kind==='rpc'?f.routines:f.buckets)
      .filter(item=>(kind==='rpc'?normalized(item.name):item.name)===name)
      .map(item=>({path:f.path,source:f.source,markers:item.markers})));
    const marker=kind==='rpc'?'declaration-candidate':'bucket-insert-candidate';
    const old=matches.some(x=>x.source==='historical'&&x.markers.includes(marker));
    const proposal=matches.some(x=>x.source==='proposal'&&x.markers.includes(marker));
    return {kind,name,consumerPaths:paths,status:old?'historical-candidate':proposal?'proposal-only':'definition-unresolved',evidence:matches};
  });
  const summary={};
  for(const entry of entries) {
    const key=entry.kind+':'+entry.status;
    summary[key]=(summary[key]??0)+1;
  }
  return {summary,entries,limitations:'Lexical evidence only; dynamic SQL, overloaded signatures, default EXECUTE, search_path, effective grants, RLS, storage visibility, object paths and production existence are not established. Nothing is executed or granted.'};
}
export function inventoryServices(root,consumers) {
  const history=inventory(root);
  verifyLock(history.lock,JSON.parse(readFileSync(join(root,'docs/schema18-source-lock.json'),'utf8')));
  const proposals=['docs/sql/phase12-pss-atomic-proposal.sql'];
  const source=path=>{
    const full=join(root,path);
    if(!lstatSync(full).isFile())throw Error('Expected regular SQL file: '+path);
    return {path,content:readFileSync(full,'utf8')};
  };
  return serviceCoverage(consumers,history.entries.map(e=>source(e.path)),proposals.map(source));
}
