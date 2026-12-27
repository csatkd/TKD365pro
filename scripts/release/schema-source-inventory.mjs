import { createHash } from 'node:crypto';
import { lstatSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const SOURCE_DIRS = Object.freeze(['.migration-backup/supabase/migrations','supabase/fixes']);
const sha = value => createHash('sha256').update(value).digest('hex');
const sort = values => [...values].sort();
// Lexical inventory only, not a parser: preserve offsets, mask comments and
// quoted literals; inspect dollar bodies separately, since these may be
// procedural code OR ordinary string payloads. Never execute any source.
export function scanSql(sql, depth=0) {
  let i=0, code='', bodies=[], literals=[], opaque=false;
  const mask = end => { code += sql.slice(i,end).replace(/[^\n]/g,' '); i=end; };
  while(i<sql.length) {
    if(sql.startsWith('--',i)) { let end=sql.indexOf('\n',i); mask(end<0?sql.length:end); continue; }
    if(sql.startsWith('/*',i)) {
      let end=i+2, nesting=1;
      while(end<sql.length && nesting) {
        if(sql.startsWith('/*',end)){nesting++;end+=2;}
        else if(sql.startsWith('*/',end)){nesting--;end+=2;}
        else end++;
      }
      if(nesting)opaque=true;
      mask(end); continue;
    }
    if(sql[i]==="'" || sql[i]==='"') {
      const q=sql[i], escape=q==="'" && /(?:^|\W)e$/i.test(sql.slice(Math.max(0,i-2),i));
      let end=i+1, closed=false;
      while(end<sql.length) {
        if(escape && sql[end]==='\\'){end+=2;continue;}
        if(sql[end]===q){if(sql[end+1]===q){end+=2;continue;}end++;closed=true;break;}
        end++;
      }
      if(!closed)opaque=true;
      if(closed && q==="'")literals.push({offset:i,value:sql.slice(i+1,end-1).replace(/''/g,"'")});
      // Preserve double-quoted identifiers only when simple identifier syntax.
      if(q==='"' && /^"[a-z_][a-z0-9_]*"$/i.test(sql.slice(i,end))) {code+=sql.slice(i,end);i=end;}
      else mask(Math.min(end,sql.length));
      continue;
    }
    const tag=sql[i]==='$' && sql.slice(i).match(/^\$(?:[a-z_][a-z0-9_]*)?\$/i)?.[0];
    if(tag) {
      const end=sql.indexOf(tag,i+tag.length);
      if(end<0){opaque=true;mask(sql.length);continue;}
      if(depth<2)bodies.push(scanSql(sql.slice(i+tag.length,end),depth+1)); else opaque=true;
      mask(end+tag.length); continue;
    }
    code+=sql[i++];
  }
  return {sql,code,bodies,literals,opaque};
}
const risks = {
  destructive:/\b(?:DROP|TRUNCATE|DELETE\s+FROM)\b/i,
  writes:/\b(?:INSERT\s+INTO|UPDATE\s+\w|COPY\s+|MERGE\s+INTO)\b/i,
  privileges:/\b(?:GRANT|REVOKE|CREATE\s+POLICY|ALTER\s+POLICY|DISABLE\s+ROW\s+LEVEL\s+SECURITY)\b/i,
  privilegedCode:/\bSECURITY\s+DEFINER\b/i,
  procedural:/\b(?:DO|EXECUTE|CREATE\s+(?:OR\s+REPLACE\s+)?(?:FUNCTION|PROCEDURE))\b/i,
  authOrStorage:/\b(?:auth|storage)\s*\./i,
  externalOrScheduled:/\b(?:cron|net|http|vault)\s*\.|\b(?:pg_cron|pg_net|http_post)\b/i,
};
const identifier='(?:"[a-z_][a-z0-9_]*"|[a-z_][a-z0-9_]*)';
const objectName='(?:'+identifier+'\\s*\\.\\s*)?'+identifier;
const normalized=name=>name.replace(/["\s]/g,'').toLowerCase();
export function classifySql(sql) {
  const tables=new Set(), views=new Set(), enums=new Map(), flags=new Set();
  const visit = node => {
    for(const [key,pattern] of Object.entries(risks))if(pattern.test(node.code))flags.add(key);
    if(node.bodies.length || node.opaque)flags.add('quotedOrOpaqueBody');
    for(const m of node.code.matchAll(new RegExp('\\bCREATE\\s+TABLE\\s+(?:IF\\s+NOT\\s+EXISTS\\s+)?('+objectName+')\\s*\\(','gi')))tables.add(normalized(m[1]));
    for(const m of node.code.matchAll(new RegExp('\\bCREATE\\s+(?:OR\\s+REPLACE\\s+)?(?:MATERIALIZED\\s+)?VIEW\\s+(?:IF\\s+NOT\\s+EXISTS\\s+)?('+objectName+')(?=\\s|\\(|;)','gi')))views.add(normalized(m[1]));
    for(const m of node.code.matchAll(new RegExp('\\bCREATE\\s+TYPE\\s+('+objectName+')\\s+AS\\s+ENUM\\s*\\(([^)]*)\\)','gi'))) {
      const key=normalized(m[1]);
      const raw=node.sql.slice(m.index,m.index+m[0].length);
      // Fingerprint declaration labels, never include literal contents in reports.
      const fingerprint=sha(JSON.stringify([...raw.matchAll(/'((?:''|[^'])*)'/g)].map(x=>x[1])));
      if(!enums.has(key))enums.set(key,new Set());
      enums.get(key).add(fingerprint);
    }
    for(const body of node.bodies)visit(body);
  };
  visit(scanSql(sql));
  return {tables:sort(tables),views:sort(views),enums:sort(enums.keys()).map(name=>({name,signatures:sort(enums.get(name))})),markers:sort(flags)};
}
function assertDir(root, relative) {
  let current=root;
  for(const part of relative.split('/')) {
    current=join(current,part);
    if(!lstatSync(current).isDirectory())throw Error('Expected real directory: '+relative);
  }
  return current;
}
export function inventory(root) {
  const entries=[];
  for(const dir of SOURCE_DIRS) {
    const folder=assertDir(root,dir);
    for(const filename of sort(readdirSync(folder))) {
      if(!filename.endsWith('.sql'))continue;
      if(!/^[a-zA-Z0-9_.-]+\.sql$/.test(filename))throw Error('Unexpected SQL filename');
      const path=dir+'/'+filename, file=join(folder,filename);
      if(!lstatSync(file).isFile())throw Error('Expected regular SQL file: '+path);
      const bytes=readFileSync(file);
      entries.push({path,bytes:bytes.length,sha256:sha(bytes),...classifySql(bytes.toString('utf8'))});
    }
  }
  entries.sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
  const tables=new Set(), views=new Set(), enums=new Map(), markerCounts={};
  for(const entry of entries) {
    for(const table of entry.tables)tables.add(table);
    for(const view of entry.views)views.add(view);
    for(const item of entry.enums) {
      if(!enums.has(item.name))enums.set(item.name,new Set());
      for(const signature of item.signatures)enums.get(item.name).add(signature);
    }
    for(const flag of entry.markers)markerCounts[flag]=(markerCounts[flag]??0)+1;
  }
  const lock={version:1,counts:Object.fromEntries(SOURCE_DIRS.map(dir=>[dir,entries.filter(e=>e.path.startsWith(dir+'/')).length])),
    digest:sha(JSON.stringify(entries.map(({path,bytes,sha256})=>({path,bytes,sha256}))))};
  return {lock,summary:{files:entries.length,bytes:entries.reduce((n,e)=>n+e.bytes,0),tableCandidates:tables.size,viewCandidates:views.size,enumCandidates:enums.size,
    incompatibleEnumCandidates:sort([...enums].filter(([,v])=>v.size>1).map(([name])=>name)),markerCounts},
    entries, limitations:'Heuristic lexical inventory, not a parser or migration plan. Every source requires manual review.'};
}
export function verifyLock(actual, expected) {
  if(JSON.stringify(actual)!==JSON.stringify(expected))throw Error('Historical SQL inventory changed; review source and explicitly refresh the lock.');
}

// Lexical service evidence: routine names, declaration security clauses,
// explicit EXECUTE grants/revokes, and references to known bucket literals.
// Not effective privileges, signatures, ordering, public status or a policy audit.
export function classifyServiceSql(sql,bucketNames) {
  const routines=new Map(), buckets=new Map(), wanted=new Set(bucketNames);
  const add=(map,name,marker)=>{
    if(!map.has(name))map.set(name,new Set());
    map.get(name).add(marker);
  };
  const endOfStatement=(code,start)=>{const end=code.indexOf(';',start);return end<0?code.length:end;};
  const visit=node=>{
    for(const m of node.code.matchAll(new RegExp('\\bCREATE\\s+(?:OR\\s+REPLACE\\s+)?(?:FUNCTION|PROCEDURE)\\s+('+objectName+')\\s*\\(','gi'))) {
      const name=normalized(m[1]);
      const header=node.code.slice(m.index,endOfStatement(node.code,m.index));
      add(routines,name,'declaration-candidate');
      if(/\bSECURITY\s+DEFINER\b/i.test(header))add(routines,name,'declared-security-definer');
      if(/\bSECURITY\s+INVOKER\b/i.test(header))add(routines,name,'declared-security-invoker');
    }
    for(const m of node.code.matchAll(new RegExp('\\b(GRANT|REVOKE)\\s+EXECUTE\\s+ON\\s+(?:FUNCTION|PROCEDURE)\\s+('+objectName+')\\s*\\(','gi')))
      add(routines,normalized(m[2]),m[1].toLowerCase()+'-execute-candidate');
    for(const m of node.code.matchAll(/\bINSERT\s+INTO\s+(?:"storage"|storage)\s*\.\s*(?:"buckets"|buckets)(?=\s|\(|$)/gi)) {
      const end=endOfStatement(node.code,m.index);
      for(const lit of node.literals)if(lit.offset>=m.index && lit.offset<end && wanted.has(lit.value))
        add(buckets,lit.value,'bucket-insert-candidate');
    }
    for(const m of node.code.matchAll(/\b(?:CREATE|ALTER)\s+POLICY\b/gi)) {
      const end=endOfStatement(node.code,m.index), clause=node.code.slice(m.index,end);
      if(!/\bON\s+(?:"storage"|storage)\s*\.\s*(?:"objects"|objects)(?=\s|$)/i.test(clause))continue;
      for(const lit of node.literals)if(lit.offset>=m.index && lit.offset<end && wanted.has(lit.value))
        add(buckets,lit.value,'storage-policy-literal-candidate');
    }
    for(const body of node.bodies)visit(body);
  };
  visit(scanSql(sql));
  const list=map=>sort(map.keys()).map(name=>({name,markers:sort(map.get(name))}));
  return {routines:list(routines),buckets:list(buckets)};
}
