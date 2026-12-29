// Inventory committed SQL sources only. Never concatenate, parse as executable
// SQL, apply to a database or output the content of a statement.
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { lstat,readFile } from 'node:fs/promises';
import { join } from 'node:path';
const roots=['.migration-backup/supabase/migrations','supabase/fixes'];
const hex=v=>typeof v==='string'&&/^[a-f0-9]{40}$/.test(v);
const hash=(value,algorithm='sha256')=>createHash(algorithm).update(value).digest('hex');
export const sha256=bytes=>hash(bytes);
export const gitBlobSha=bytes=>hash(Buffer.concat([Buffer.from('blob '+bytes.length+'\0'),bytes]),'sha1');
const pathRule=/^(?:\.migration-backup\/supabase\/migrations\/\d{14}|supabase\/fixes\/\d{8})_[A-Za-z0-9_-]+\.sql$/;
export function classifySqlPath(path){
 if(typeof path!=='string'||!pathRule.test(path))throw Error('Unexpected SQL inventory path');
 const historical=path.startsWith(roots[0]+'/'),name=path.slice(path.lastIndexOf('/')+1);
 const explicitVariant=/_production\.sql$/i.test(name)?'production-specific':/_development\.sql$/i.test(name)?'development-specific':'unspecified';
 const dataName=/(?:^|_)(?:seed_demo|mock_data|sample_data|demo_accounts)(?:_|\.|$)/i.test(name);
 return {group:historical?'historical':'fix',variant:explicitVariant,dataNameWarning:dataName,disposition:'manual-review-required'};
}
// Conservative lexical warnings (may include comments, string literals or
// function bodies). This is not a SQL parser or migration ordering engine.
export function sqlWarnings(text){
 return [
  ['DATA_CHANGE',/\b(?:INSERT\s+INTO|UPDATE\s+|DELETE\s+FROM|TRUNCATE\b)/i],
  ['DESTRUCTIVE_DDL',/\b(?:DROP\s+(?:TABLE|SCHEMA|POLICY|FUNCTION|TYPE|VIEW|TRIGGER|INDEX|COLUMN)|ALTER\s+TABLE[\s\S]{0,500}\bDROP\b)/i],
  ['SECURITY_OR_PRIVILEGES',/\b(?:ROW\s+LEVEL\s+SECURITY|SECURITY\s+DEFINER|CREATE\s+POLICY|GRANT\s+|REVOKE\s+)/i],
  ['AUTH_OR_STORAGE',/\b(?:auth|storage)\s*\./i],
 ].filter(([,r])=>r.test(text)).map(([id])=>id);
}
export function parseSqlTree(bytes){
 const entries=bytes.toString('utf8').split('\0').filter(Boolean),seen=new Set(),out=[];
 for(const row of entries){
  const m=/^(100644|100755) blob ([a-f0-9]{40})\t(.+)$/.exec(row);
  if(!m||!pathRule.test(m[3])||seen.has(m[3]))throw Error('SQL tree refused');
  seen.add(m[3]);out.push({path:m[3],blob:m[2]});
 }
 if(!out.some(e=>e.path.startsWith(roots[0]+'/'))||!out.some(e=>e.path.startsWith(roots[1]+'/'))||out.length>5000)throw Error('SQL source groups incomplete');
 return out.sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
}
export async function inventorySqlSources(root,revision){
 if(!hex(revision))throw Error('Exact revision required');
 const result=spawnSync('git',['ls-tree','-r','-z',revision,'--',...roots],{cwd:root,maxBuffer:4*1024*1024,timeout:10000});
 if(result.status!==0)throw Error('Committed SQL tree unavailable');
 const paths=parseSqlTree(result.stdout),files=[];
 for(const entry of paths){
  const file=join(root,entry.path),s=await lstat(file);
  if(!s.isFile()||s.isSymbolicLink()||s.size<1||s.size>2*1024*1024)throw Error('SQL file refused');
  const bytes=await readFile(file);
  if(bytes.length!==s.size||gitBlobSha(bytes)!==entry.blob)throw Error('SQL working copy differs from revision');
  files.push({...entry,bytes:bytes.length,sha256:sha256(bytes),...classifySqlPath(entry.path),warnings:sqlWarnings(bytes.toString('utf8'))});
 }
 const summary={historical:files.filter(f=>f.group==='historical').length,fixes:files.filter(f=>f.group==='fix').length,productionSpecific:files.filter(f=>f.variant==='production-specific').length,developmentSpecific:files.filter(f=>f.variant==='development-specific').length,dataNameWarnings:files.filter(f=>f.dataNameWarning).length,lexicalDataChanges:files.filter(f=>f.warnings.includes('DATA_CHANGE')).length};
 return {schema:1,revision,scope:'committed-sql-inventory-only',status:'inventory-complete',applicationOrder:'not-determined',schemaExecution:'not-tested-by-inventory',publication:'blocked',migrationApproval:'not-granted',summary,files};
}
