// Evidence only: lexical boundary scanner, NOT a PostgreSQL parser or executor.
// SQL bodies, literals and comments never appear in the report.
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {inventorySqlSources,sha256} from '../release/candidate-sql-inventory.mjs';

export function splitSql(source){
  const result=[]; let start=0,masked='',i=0,line=1,startLine=1,seen=false;
  const take=(end,hide=false)=>{
    const part=source.slice(i,end);
    if(!seen&& !hide && /\S/.test(part)){startLine=line;seen=true;}
    line+=(part.match(/\n/g)||[]).length;
    masked+=hide?part.replace(/[^\n]/g,' '):part;i=end;
  };
  const finish=()=>{
    if(masked.trim()){
      result.push({line:startLine,sql:source.slice(start,i).trim(),masked:masked.trim()});
    }
    start=i;masked='';seen=false;startLine=line;
  };
  while(i<source.length){
    if(source.startsWith('--',i)){
      const end=source.indexOf('\n',i);take(end<0?source.length:end,true);continue;
    }
    if(source.startsWith('/*',i)){
      let depth=1,j=i+2;
      while(j<source.length&&depth){
        if(source.startsWith('/*',j)){depth++;j+=2;}
        else if(source.startsWith('*/',j)){depth--;j+=2;}
        else j++;
      }
      if(depth)throw Error('unterminated-comment');take(j,true);continue;
    }
    const c=source[i];
    if(c==='\''||c==='"'){
      const escape=c==='\''&&/(?:^|[^\w$])[eE]$/.test(source.slice(Math.max(0,i-2),i));
      let j=i+1,closed=false;
      while(j<source.length){
        if(escape&&source[j]==='\\'){j+=2;continue;}
        if(source[j]===c){
          if(source[j+1]===c){j+=2;continue;}
          j++;closed=true;break;
        }j++;
      }
      if(!closed)throw Error('unterminated-quote');
      // Keep only ordinary quoted identifiers, never quoted values.
      if(c==='"'&&/^"[A-Za-z_][A-Za-z0-9_]*"$/.test(source.slice(i,j)))take(j);
      else take(j,true);
      continue;
    }
    if(c==='$'&&(!i||!/[\w$]/.test(source[i-1]))){
      const tag=/^\$(?:[A-Za-z_][A-Za-z0-9_]*)?\$/.exec(source.slice(i))?.[0];
      if(tag){
        const end=source.indexOf(tag,i+tag.length);
        if(end<0)throw Error('unterminated-dollar-body');take(end+tag.length,true);continue;
      }
    }
    if(c==='\\')throw Error('unsupported-backslash');
    take(i+1);
    if(c===';')finish();
  }
  if(masked.trim())throw Error('unterminated-statement');
  return result;
}
const ident='(?:"[A-Za-z_][A-Za-z0-9_]*"|[A-Za-z_][A-Za-z0-9_]*)';
const qualified=ident+'(?:\\s*\\.\\s*'+ident+')?';
const norm=s=>s.replace(/\s/g,'').split('.').map(v=>v.startsWith('"')?v.slice(1,-1):v.toLowerCase()).join('.');
const publicName=s=>{const n=norm(s);return n.includes('.')?n:'public.'+n;};
const rules=[
 ['table','CREATE\\s+(?:UNLOGGED\\s+)?TABLE\\s+(?:IF\\s+NOT\\s+EXISTS\\s+)?',qualified],
 ['type','CREATE\\s+TYPE\\s+',qualified],
 ['index','CREATE\\s+(?:UNIQUE\\s+)?INDEX\\s+(?:CONCURRENTLY\\s+)?(?:IF\\s+NOT\\s+EXISTS\\s+)?',qualified],
 ['view','CREATE\\s+(?:OR\\s+REPLACE\\s+)?(?:MATERIALIZED\\s+)?VIEW\\s+(?:IF\\s+NOT\\s+EXISTS\\s+)?',qualified],
 ['function','CREATE\\s+(?:OR\\s+REPLACE\\s+)?(?:FUNCTION|PROCEDURE)\\s+',qualified],
 ['policy','CREATE\\s+POLICY\\s+',ident],
 ['trigger','CREATE\\s+(?:OR\\s+REPLACE\\s+)?(?:CONSTRAINT\\s+)?TRIGGER\\s+',ident],
 ['alter-table','ALTER\\s+TABLE\\s+(?:IF\\s+EXISTS\\s+)?(?:ONLY\\s+)?',qualified],
 ['alter-type','ALTER\\s+TYPE\\s+',qualified],
];
export function describeStatement(statement){
  const text=statement.masked, dependencies=new Set();
  let kind='other',object=null;
  for(const [k,prefix,name] of rules){
    const m=new RegExp('^'+prefix+'('+name+')(?=\\s|\\(|;|$)','i').exec(text);
    if(!m)continue;
    kind=k;object=publicName(m[1]);
    if(k==='policy'||k==='trigger'){
      const table=new RegExp('\\bON\\s+('+qualified+')','i').exec(text.slice(m[0].length));
      object=table?publicName(table[1])+':'+norm(m[1]):null;
      if(table)dependencies.add(publicName(table[1]));
    }
    if(k==='index'){
      const table=new RegExp('\\bON\\s+(?:ONLY\\s+)?('+qualified+')','i').exec(text.slice(m[0].length));
      if(table){
        const relation=publicName(table[1]);dependencies.add(relation);
        if(!norm(m[1]).includes('.'))object=relation.split('.')[0]+'.'+norm(m[1]);
      }
    }
    if(k==='alter-table')dependencies.add(object);
    break;
  }
  if(kind==='other'){
    if(/^(?:INSERT|UPDATE|DELETE|TRUNCATE|COPY|MERGE|WITH)\b/i.test(text))kind='data-or-cte';
    else if(/^DO\b/i.test(text))kind='opaque-do';
    else if(/^DROP\b/i.test(text))kind='drop';
    else if(/^(?:GRANT|REVOKE|ALTER\s+DEFAULT\s+PRIVILEGES)\b/i.test(text))kind='privilege';
    else if(/^(?:SELECT|CALL|EXECUTE)\b/i.test(text))kind='query-or-call';
  }
  for(const m of text.matchAll(new RegExp('\\bREFERENCES\\s+('+qualified+')','gi')))dependencies.add(publicName(m[1]));
  // Qualified relation references in static text only. No function-body inference.
  for(const m of text.matchAll(new RegExp('\\b(?:FROM|JOIN)\\s+('+ident+'\\s*\\.\\s*'+ident+')','gi')))dependencies.add(publicName(m[1]));
  const warnings=[];
  if(/\bSECURITY\s+DEFINER\b/i.test(text))warnings.push('security-definer-review');
  if(kind==='policy'&&/\b(?:USING|WITH\s+CHECK)\s*\(\s*true\s*\)/i.test(text))warnings.push('unconditional-policy-clause');
  if(kind==='alter-table'&&/\bDISABLE\s+ROW\s+LEVEL\s+SECURITY\b/i.test(text))warnings.push('rls-disabled');
  return {line:statement.line,kind,object,dependencies:[...dependencies].sort(),sha256:sha256(statement.sql),warnings};
}

export async function readCatalog(root,revision){
  const inventory=await inventorySqlSources(root,revision);
  const files=[],definitions=new Map(),statements=new Map(),tables=new Set(),counts={};
  for(const file of inventory.files){
    const bytes=await readFile(join(root,file.path));
    if(sha256(bytes)!==file.sha256)throw Error('SQL source changed during catalog read');
    const source=bytes.toString('utf8');
    let split;
    try{split=splitSql(source);}catch(error){files.push({path:file.path,sha256:file.sha256,variant:file.variant,status:'lexical-review-required',reason:error.message});continue;}
    const entries=split.map(describeStatement);
    files.push({path:file.path,sha256:file.sha256,variant:file.variant,status:'indexed',statements:entries});
    for(let i=0;i<entries.length;i++){
      const s=entries[i];
      counts[s.kind]=(counts[s.kind]??0)+1;
      const ref={path:file.path,line:s.line,sha256:s.sha256,variant:file.variant};
      statements.set(file.path+':'+s.sha256,{...s,sql:split[i].sql,variant:file.variant});
      if(s.kind==='table'&&s.object)tables.add(s.object);
      if(s.object&&['table','type','index','view','function','policy','trigger'].includes(s.kind)){
        const key=s.kind+':'+s.object;
        if(!definitions.has(key))definitions.set(key,[]);
        definitions.get(key).push(ref);
      }
    }
  }
  const repeatedDefinitions=[...definitions].filter(([,refs])=>refs.length>1).map(([object,refs])=>({
    object,definitionHashes:new Set(refs.map(r=>r.sha256)).size,refs,disposition:'manual-reconciliation-required'
  }));
  const dependencyGaps=files.flatMap(f=>(f.statements??[]).flatMap(s=>s.dependencies.filter(d=>d.startsWith('public.')&&!tables.has(d)&&!definitions.has('view:'+d)).map(dependency=>({path:f.path,line:s.line,object:s.object,dependency}))));
  return {report:{schema:1,revision,scope:'lexical-source-catalog',publication:'blocked',summary:{files:files.length,indexedFiles:files.filter(f=>f.status==='indexed').length,quarantinedFiles:files.filter(f=>f.status!=='indexed').length,statements:Object.values(counts).reduce((a,b)=>a+b,0),counts,tableNames:tables.size,repeatedDefinitions:repeatedDefinitions.length,dependencyGaps:dependencyGaps.length},files,repeatedDefinitions,dependencyGaps},statements};
}
