import { lstatSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { classifySql, inventory, verifyLock } from './schema-source-inventory.mjs';

export const SOURCE_ROOTS=Object.freeze(['artifacts/tkd365pro/src','artifacts/api-server/src']);
const sorted=values=>[...values].sort();
const normalize=s=>s.startsWith('public.')?s.slice(7):s;
const isSource=p=>SOURCE_ROOTS.some(root=>p.startsWith(root+'/')) && /\.(?:ts|tsx|js|jsx|mjs|cjs)$/.test(p);

// Heuristic inventory only: literal method arguments are candidates, not
// proof of a Supabase database call. Neither source snippets nor argument
// values except identifier-like object names are emitted. Dynamic calls and
// indirect service wrappers require human review.
export function literalReferences(code) {
  const refs=new Map();
  const rx=/\.\s*(from|rpc)\s*\(\s*(['"`])([a-zA-Z_][a-zA-Z0-9_-]*(?:\.[a-zA-Z_][a-zA-Z0-9_-]*)?)\2\s*(?=[,)])/g;
  for(const m of code.matchAll(rx)) {
    const prefix=code.slice(Math.max(0,m.index-100),m.index);
    if(m[1]==='from' && /\b(?:Array|Buffer|Object|Uint8Array|Uint16Array|Int32Array)\s*$/.test(prefix))continue;
    const kind=m[1]==='rpc'?'rpc':/\.\s*storage\s*$/.test(prefix)?'storage':'relation';
    if(kind!=='storage' && m[3].includes('-'))continue;
    const name=kind==='storage'?m[3]:normalize(m[3]);refs.set(kind+':'+name,{kind,name});
  }
  return [...refs.values()].sort((a,b)=>(a.kind+':'+a.name).localeCompare(b.kind+':'+b.name));
}
function safeFile(root,path) {
  if(!isSource(path)||path.split('/').some(s=>!s||s==='.'||s==='..'))throw Error('Invalid source path');
  let at=root;
  for(const [i,part] of path.split('/').entries()) {
    at=join(at,part);
    const st=lstatSync(at);
    if(i===path.split('/').length-1?!st.isFile():!st.isDirectory())throw Error('Non-regular source: '+path);
  }
  return readFileSync(at,'utf8');
}
export function coverage(files,coreTables,historicalTables,historicalViews=new Set()) {
  const refs=new Map();
  for(const {path,content} of files) {
    for(const ref of literalReferences(content)) {
      const key=ref.kind+':'+ref.name;
      if(!refs.has(key))refs.set(key,{...ref,paths:new Set()});
      refs.get(key).paths.add(path);
    }
  }
  const entries=[...refs.values()].map(({kind,name,paths})=>({
    kind,name,paths:sorted(paths),
    status:kind!=='relation'?'not-assessed':coreTables.has(name)?'fixture-candidate':
      historicalTables.has(name)?'historical-source-only':historicalViews.has(name)?'historical-view-only':'definition-not-found-in-inventoried-sql',
  })).sort((a,b)=>(a.kind+':'+a.name).localeCompare(b.kind+':'+b.name));
  const summary={files:files.length,relationCandidates:0,fixtureCandidates:0,historicalOnly:0,historicalViewOnly:0,definitionsNotFound:0,rpcCandidates:0,storageCandidates:0};
  for(const item of entries) {
    if(item.kind==='rpc')summary.rpcCandidates++;
    else if(item.kind==='storage')summary.storageCandidates++;
    else {
      summary.relationCandidates++;
      if(item.status==='fixture-candidate')summary.fixtureCandidates++;
      else if(item.status==='historical-source-only')summary.historicalOnly++;
      else if(item.status==='historical-view-only')summary.historicalViewOnly++;
      else summary.definitionsNotFound++;
    }
  }
  return {summary,entries,limitations:'Literal references only; comments, dynamic calls, views, services and non-database methods can cause false positives/negatives. No compatibility or authorization proof.'};
}
export function verifyConsumerAnchors(report,anchors) {
  const map=new Map(report.entries.map(e=>[e.kind+':'+e.name,e]));
  for(const anchor of anchors) {
    if(!isSource(anchor.path))throw Error('Invalid consumer anchor path');
    for(const name of anchor.relations)if(!map.get('relation:'+name)?.paths.includes(anchor.path))
      throw Error('Consumer anchor changed: '+anchor.path+' / '+name);
  }
}
export function inventoryConsumers(root,trackedPaths) {
  const historical=inventory(root);
  verifyLock(historical.lock,JSON.parse(readFileSync(join(root,'docs/schema18-source-lock.json'),'utf8')));
  const history=new Set(historical.entries.flatMap(e=>e.tables.map(normalize)));
  const views=new Set(historical.entries.flatMap(e=>e.views.map(normalize)));
  const candidate=new Set(['scripts/security/schema-core-fixture.sql','scripts/security/schema-business-fixture.sql','scripts/security/schema-completion-fixture.sql']
    .flatMap(path=>classifySql(readFileSync(join(root,path),'utf8')).tables.map(normalize)));
  const paths=sorted(new Set(trackedPaths.filter(isSource)));
  if(!paths.length)throw Error('Tracked application sources unavailable');
  const report=coverage(paths.map(path=>({path,content:safeFile(root,path)})),candidate,history,views);
  verifyConsumerAnchors(report,JSON.parse(readFileSync(join(root,'docs/schema19-consumer-anchors.json'),'utf8')));
  return report;
}
