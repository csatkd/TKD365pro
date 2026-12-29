import {readFile} from 'node:fs/promises';
import {baselineManifest,buildBaseline} from './baseline.mjs';
import {splitSql} from './source-catalog.mjs';
import {sha256} from '../release/candidate-sql-inventory.mjs';
export const extensionManifest=()=>readFile(new URL('./phase36-structure.json',import.meta.url),'utf8').then(JSON.parse);
export async function buildBusinessStructure(catalog,extension,base=undefined){
  if(extension.schema!==1||extension.scope!=='reviewed-competition-extension-fixture'||!Array.isArray(extension.entries)||!Array.isArray(extension.types))throw Error('Extension denied');
  base??=await baselineManifest();
  const enumSql=[],seen=new Set();
  for(const e of extension.types){
    const parent=catalog.statements.get(e.path+':'+e.parentSha256);
    if(!parent||parent.kind!=='opaque-do'||parent.variant!=='unspecified'||sha256(parent.sql)!==e.parentSha256||seen.has(e.object))throw Error('Enum provenance denied');
    const declaration=parent.sql.match(/CREATE TYPE public\.([a-z_]+) AS ENUM \([^;]+\);/);
    if(!declaration||declaration[0]!==e.sql||e.object!=='public.'+declaration[1]||!/^CREATE TYPE public\.[a-z_]+ AS ENUM \('[a-z_]+'(?:, '[a-z_]+')*\);$/.test(e.sql))throw Error('Enum declaration denied');
    if(splitSql(e.sql).length!==1)throw Error('Enum statement denied');
    seen.add(e.object);enumSql.push(e.sql);
  }
  const combined=buildBaseline(catalog,{...base,entries:[...base.entries,...extension.entries]});
  return {...combined,sql:enumSql.join('\n')+'\n'+combined.sql,enumCount:combined.counts.type+enumSql.length,addedTables:combined.counts.table-base.entries.filter(e=>e.kind==='table').length,extensionEntries:extension.entries.length,extractedEnums:enumSql.length};
}
