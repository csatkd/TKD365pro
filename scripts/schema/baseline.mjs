import {readFile} from 'node:fs/promises';
import {sha256} from '../release/candidate-sql-inventory.mjs';
import {splitSql} from './source-catalog.mjs';

const nameRule=/^(?:public|tkd23_private)\.[a-z_][a-z0-9_]*$/;
const triggerRule=/^public\.[a-z_][a-z0-9_]*:[a-z_][a-z0-9_]*$/;
const kinds=new Set(['type','table','index','alter-table','function','trigger']);
export async function baselineManifest(){
  return JSON.parse(await readFile(new URL('./approved-baseline.json',import.meta.url),'utf8'));
}
// The manifest is an explicit reviewed immutable-statement selection, not a
// dynamic filter of historical SQL. All unlisted material is excluded.
export function buildBaseline(catalog,manifest){
  if(manifest.schema!==1||manifest.scope!=='partial-structure-only-local-fixture'||!Array.isArray(manifest.entries)||!manifest.entries.length)throw Error('Baseline manifest refused');
  const seen=new Set(),objects=new Set(),tables=new Set(['auth.users']),entries=[],sql=[];
  for(const e of manifest.entries){
    const key=e.path+':'+e.sha256,s=catalog.statements.get(key);
    if(!s||seen.has(key)||s.kind!==e.kind||s.object!==e.object||s.variant!=='unspecified'||!kinds.has(e.kind)||
       !(e.kind==='trigger'?triggerRule:nameRule).test(e.object)||sha256(s.sql)!==e.sha256)throw Error('Unapproved or changed statement');
    const parsed=splitSql(s.sql);
    if(parsed.length!==1)throw Error('Statement boundary changed');
    const masked=parsed[0].masked;
    if(e.kind==='alter-table'&&(!/^ALTER\s+TABLE\s+[\w.]+\s+ADD\s+COLUMN\b/i.test(masked)||/\b(?:DROP|DISABLE|GRANT|REVOKE|RENAME)\b/i.test(masked)))throw Error('Non-additive table alteration');
    if(e.kind==='type'&&!/^CREATE\s+TYPE\s+[\w.]+\s+AS\s+ENUM\b/i.test(masked))throw Error('Non-enum type');
    if(e.kind==='function'&&(e.object!=='public.handle_updated_at'||/\bSECURITY\s+DEFINER\b/i.test(masked)))throw Error('Function outside reviewed scope');
    if(e.kind==='trigger'&&!/EXECUTE\s+FUNCTION\s+public\.handle_updated_at\s*\(\s*\)/i.test(masked))throw Error('Trigger outside reviewed scope');
    for(const d of s.dependencies)if(!tables.has(d)&&!(e.kind==='table'&&d===e.object))throw Error('Unresolved baseline relation dependency: '+d);
    const objectKey=e.kind+':'+e.object;
    if(e.kind!=='alter-table'&&objects.has(objectKey))throw Error('Duplicate baseline definition');
    if(e.kind==='table')tables.add(e.object);
    objects.add(objectKey);seen.add(key);entries.push({...e,line:s.line,dependencies:s.dependencies});sql.push(s.sql);
  }
  tables.delete('auth.users');
  const tableNames=[...tables].sort();
  // Intentionally deny all API roles, even service_role in this partial model.
  // No old RLS policy, grants, Auth signup or data statements are restored here.
  const lockdown=tableNames.map(t=>'ALTER TABLE '+t+' ENABLE ROW LEVEL SECURITY;\nREVOKE ALL ON TABLE '+t+' FROM PUBLIC, anon, authenticated, service_role;').join('\n');
  return {sql:sql.join('\n\n')+'\n'+lockdown+'\nREVOKE ALL ON ALL SEQUENCES IN SCHEMA tkd23_private FROM PUBLIC, anon, authenticated, service_role;\nREVOKE ALL ON FUNCTION public.handle_updated_at() FROM PUBLIC, anon, authenticated, service_role;\n',tableNames,entries,counts:entries.reduce((a,e)=>(a[e.kind]=(a[e.kind]??0)+1,a),{})};
}
