import { createHash } from 'node:crypto';
import { readFileSync,lstatSync } from 'node:fs';
import { join } from 'node:path';
import { scanSql, inventory, verifyLock } from './schema-source-inventory.mjs';

const sha=s=>createHash('sha256').update(s).digest('hex');
const namePattern='(?:"[a-z_][a-z0-9_]*"|[a-z_][a-z0-9_]*)';
const objectPattern='(?:'+namePattern+'\\s*\\.\\s*)?'+namePattern;
const normalize=s=>s.replace(/"/g,'').replace(/\s/g,'').toLowerCase().replace(/^public\./,'');
const sorted=set=>[...set].sort();
const statementEnd=(code,start)=>{const end=code.indexOf(';',start);return end<0?code.length:end;};
function parens(code,start){
 let depth=0;
 for(let i=start;i<code.length;i++){
  if(code[i]==='(')depth++;
  else if(code[i]===')'&&--depth===0)return i;
 }
 return -1;
}
function splitParts(code){
 if(!code.trim())return [];
 const parts=[];let depth=0,start=0;
 for(let i=0;i<code.length;i++){
  if(code[i]==='('||code[i]==='[')depth++;
  else if(code[i]===')'||code[i]===']')depth--;
  else if(code[i]===','&&depth===0){parts.push([start,i]);start=i+1;}
 }
 parts.push([start,code.length]);return parts;
}
const roleNames=['public','anon','authenticated','service_role'];
function roles(text){return roleNames.filter(role=>new RegExp('(?:^|[,\\s])"?'+role+'"?(?=$|[,\\s])','i').test(text));}
const types=new Set(['uuid','text','varchar','character varying','character','char','int','integer','int2','int4','int8','smallint','bigint','bool','boolean','numeric','decimal','real','double precision','float4','float8','date','timestamp','timestamp without time zone','timestamp with time zone','timestamptz','time','time without time zone','time with time zone','timetz','interval','json','jsonb','bytea','record','void','regclass','name']);
const aliases=new Map(Object.entries({int:'integer',int4:'integer',int2:'smallint',int8:'bigint',bool:'boolean',varchar:'character varying',timestamptz:'timestamp with time zone',timestamp:'timestamp without time zone',timetz:'time with time zone',time:'time without time zone',decimal:'numeric',float4:'real',float8:'double precision'}));
function typeUnit(raw){
 const x=raw.trim().toLowerCase().replace(/\s+/g,' ').replace(/\s*\[\s*\]/g,'[]').replace(/^pg_catalog\./,'').replace(/"/g,'');
 const array=x.endsWith('[]')?'[]':'',base=array?x.slice(0,-2):x;
 if(types.has(base))return (aliases.get(base)??base)+array;
 if(/^[a-z_][a-z0-9_]*\.[a-z_][a-z0-9_]*$/.test(base))return base+array;
 return null;
}
// Only match types when the syntax is unambiguous. Unqualified user-defined
// types, typmods, polymorphics and complex defaults remain unresolved.
function signature(code){
 const result=[];
 for(const [a,b] of splitParts(code)){
  let raw=code.slice(a,b).trim().replace(/\s+(?:DEFAULT\b|=)[\s\S]*$/i,'').replace(/\s+=[\s\S]*$/,'');
  if(/^OUT\s+/i.test(raw))continue;
  if(/^VARIADIC\s+/i.test(raw))return null;
  raw=raw.replace(/^(?:INOUT|IN)\s+/i,'');
  const explicit=typeUnit(raw);
  if(explicit){result.push(explicit);continue;}
  const match=raw.match(new RegExp('^'+namePattern+'\\s+(.+)$','i'));
  const value=match&&typeUnit(match[1]);if(!value)return null;
  result.push(value);
 }
 return result;
}
function searchPath(node,start,end,header){
 // The only positive marker here is an explicit empty path. Other explicit
 // paths still need manual schema-ownership and overload review.
 const m=/\bSET\s+search_path\s*(?:TO|=)\s*/i.exec(header);
 if(!m)return 'not-explicit-in-declaration';
 const off=start+m.index+m[0].length;
 const literal=node.literals.find(x=>x.offset>=start+m.index && x.offset<end && x.offset<=off);
 if(literal?.value==='' && /^\s*$/.test(node.code.slice(literal.offset,off)))return 'explicit-empty';
 return 'explicit-review-required';
}
export function auditPrivileges(sql,referenceNames,bucketNames){
 const routines=[],privileges=[],bucketEvidence=[],schemaWide=[];
 const wanted=new Set(referenceNames),wantedBuckets=new Set(bucketNames);
 const visit=node=>{
  const code=node.code;
  for(const m of code.matchAll(new RegExp('\\bCREATE\\s+(?:OR\\s+REPLACE\\s+)?(?:FUNCTION|PROCEDURE)\\s+('+objectPattern+')\\s*\\(','gi'))){
   const name=normalize(m[1]);if(!wanted.has(name))continue;
   const start=m.index+m[0].length-1, stop=parens(code,start);if(stop<0)continue;
   const end=statementEnd(code,stop), header=code.slice(stop+1,end), args=code.slice(start+1,stop), types=signature(args);
   const security=/\bSECURITY\s+DEFINER\b/i.test(header)?'definer':/\bSECURITY\s+INVOKER\b/i.test(header)?'invoker':'default-or-unresolved';
   routines.push({name,security,searchPath:searchPath(node,stop+1,end,header),arity:splitParts(args).length,
    inputTypes:types,signatureFingerprint:sha(args.trim().replace(/\s+/g,' ').toLowerCase())});
  }
  for(const m of code.matchAll(/\b(GRANT|REVOKE)\s+(ALL(?:\s+PRIVILEGES)?|EXECUTE)\s+ON\s+(FUNCTION|PROCEDURE|ALL\s+FUNCTIONS\s+IN\s+SCHEMA|ALL\s+ROUTINES\s+IN\s+SCHEMA)\s+/gi)){
   const end=statementEnd(code,m.index),clause=code.slice(m.index,end);
   const action=m[1].toLowerCase(),grantTypes=m[2].toLowerCase().startsWith('all')?'all':'execute';
   const target=clause.match(/\b(?:TO|FROM)\s+([\s\S]*)$/i);if(!target)continue;
   const principals=roles(target[1].replace(/\b(?:WITH|CASCADE|RESTRICT|GRANTED)\b[\s\S]*$/i,''));
   if(m[3].toLowerCase().startsWith('all ')){
    const schema=clause.slice(m[0].length,target.index);
    schemaWide.push({action,grantTypes,knownRoles:principals,publicSchemaMention:/\bpublic\b/i.test(schema)});continue;
   }
   const body=clause.slice(m[0].length,target.index);
   for(const item of body.matchAll(new RegExp('('+objectPattern+')\\s*\\(','gi'))){
    const name=normalize(item[1]);if(!wanted.has(name))continue;
    const begin=item.index+item[0].length-1,stop=parens(body,begin);if(stop<0)continue;
    privileges.push({name,action,grantTypes,knownRoles:principals,inputTypes:signature(body.slice(begin+1,stop))});
   }
  }
  // A default privilege statement is only a risk marker, not a proven scope.
  for(const m of code.matchAll(/\bALTER\s+DEFAULT\s+PRIVILEGES\b/gi)){
   const clause=code.slice(m.index,statementEnd(code,m.index));
   if(/\bON\s+(?:FUNCTIONS|ROUTINES)\b/i.test(clause)){
    const action=/\bREVOKE\b/i.test(clause)?'revoke':/\bGRANT\b/i.test(clause)?'grant':'unresolved';
    const target=clause.match(/\b(?:TO|FROM)\s+([\s\S]*)$/i);
    schemaWide.push({action,grantTypes:'default-privileges',knownRoles:target?roles(target[1]):[],publicSchemaMention:/\bIN\s+SCHEMA\s+public\b/i.test(clause)});
   }
  }
  // Only static INSERT with explicit id/public and a simple VALUES tuple is
  // classified. Later statements or existing catalog state are not inferred.
  for(const m of code.matchAll(/\bINSERT\s+INTO\s+(?:"storage"|storage)\s*\.\s*(?:"buckets"|buckets)\s*\(/gi)){
   const start=m.index+m[0].length-1,end=parens(code,start);if(end<0)continue;
   const columns=code.slice(start+1,end).split(',').map(x=>normalize(x.trim()));
   const idIndex=columns.indexOf('id'),publicIndex=columns.indexOf('public');if(idIndex<0)continue;
   const values=/^\s*VALUES\s*\(/i.exec(code.slice(end+1));if(!values)continue;
   const begin=end+1+values[0].length-1,stop=parens(code,begin);if(stop<0)continue;
   const tuple=code.slice(begin+1,stop), parts=splitParts(tuple), ip=parts[idIndex];
   if(!ip)continue;
   const lit=node.literals.find(x=>x.offset>=begin+1+ip[0]&&x.offset<begin+1+ip[1]);
   if(!lit||!wantedBuckets.has(lit.value))continue;
   const pp=parts[publicIndex],value=pp?tuple.slice(pp[0],pp[1]).trim().toLowerCase():'';
   bucketEvidence.push({name:lit.value,kind:'insert-public-flag',flag:value==='true'||value==='false'?value:'unresolved'});
  }
  for(const m of code.matchAll(/\b(?:CREATE|ALTER)\s+POLICY\b/gi)){
   const end=statementEnd(code,m.index),clause=code.slice(m.index,end);
   if(!/\bON\s+(?:"storage"|storage)\s*\.\s*(?:"objects"|objects)(?=\s|$)/i.test(clause))continue;
   const known=new Set(node.literals.filter(x=>x.offset>=m.index&&x.offset<end&&wantedBuckets.has(x.value)).map(x=>x.value));
   const command=clause.match(/\bFOR\s+(ALL|SELECT|INSERT|UPDATE|DELETE)\b/i)?.[1]?.toLowerCase()??'default-or-unresolved';
   const to=clause.match(/\bTO\s+([\s\S]*?)(?=\bUSING\b|\bWITH\s+CHECK\b|$)/i);
   const knownRoles=to?roles(to[1]):['public'];
   // A single bucket equality in USING or WITH CHECK is a lexical broad-access marker.
   // Even a compound policy may be broad (OR, other policies); never certify it.
   const bucketOnly=/\b(?:USING|WITH\s+CHECK)\s*\(\s*(?:objects\s*\.\s*)?bucket_id\s*=\s*\)/i.test(clause);
   for(const name of known)bucketEvidence.push({name,kind:'policy-reference',command,knownRoles,bucketOnly});
  }
  for(const body of node.bodies)visit(body);
 };
 visit(scanSql(sql));
 return {routines,privileges,bucketEvidence,schemaWide};
}
// Direct literal client chains only; stored URLs, wrapper calls and dynamic
// bucket arguments require separate review. Never emit URL, key or object path.
export function storageClientOperations(content,bucketNames){
 const allowed=new Set(bucketNames),matches=new Map();
 const rx=/\.\s*storage\s*\.\s*from\s*\(\s*(['"`])([a-zA-Z_][a-zA-Z0-9_-]*)\1\s*\)\s*\.\s*(getPublicUrl|createSignedUrl|createSignedUrls|download|upload|update|remove|list|move|copy)\s*\(/g;
 for(const m of content.matchAll(rx)){
  if(!allowed.has(m[2]))continue;
  if(!matches.has(m[2]))matches.set(m[2],new Set());
  matches.get(m[2]).add(m[3]);
 }
 return [...matches].map(([name,methods])=>({name,methods:sorted(methods)})).sort((a,b)=>a.name.localeCompare(b.name));
}
export function reviewServices(root,consumers,{includeClientOperations=false}={}){
 const history=inventory(root);verifyLock(history.lock,JSON.parse(readFileSync(join(root,'docs/schema18-source-lock.json'),'utf8')));
 const rpc=consumers.entries.filter(e=>e.kind==='rpc'),storage=consumers.entries.filter(e=>e.kind==='storage');
 const all=[...history.entries.map(e=>({path:e.path,source:'historical'})),{path:'docs/sql/phase12-pss-atomic-proposal.sql',source:'proposal'}].map(({path,source})=>{
  const file=join(root,path);if(!lstatSync(file).isFile())throw Error('Nonregular SQL file');
  return {path,source,...auditPrivileges(readFileSync(file,'utf8'),rpc.map(x=>x.name),storage.map(x=>x.name))};
 });
 const entries=rpc.map(({name,paths})=>{
  const events=kind=>all.flatMap(e=>e[kind].filter(x=>x.name===name).map(x=>({path:e.path,source:e.source,...x})));
  const declarations=events('routines'),privileges=events('privileges');
  const historical=declarations.filter(x=>x.source==='historical');
  const signatures=sorted(new Set(historical.filter(x=>x.inputTypes!==null).map(x=>x.inputTypes.join(','))));
  const definer=historical.some(x=>x.security==='definer');
  const publicGrant=privileges.some(x=>x.source==='historical'&&x.action==='grant'&&x.knownRoles.some(y=>y==='public'||y==='anon'));
  return {name,consumerPaths:paths,declarations,privileges,recognizedHistoricalSignatures:signatures,
    priority:definer||publicGrant?'priority-review':historical.length?'review':'definition-not-historical',
    authorization:'not-certified'};
 });
 const clientOperations=new Map();
 if(includeClientOperations){
  const paths=sorted(new Set(storage.flatMap(x=>x.paths)));
  for(const path of paths){
   if(!/^(?:artifacts\/tkd365pro\/src|artifacts\/api-server\/src)\/(?:[A-Za-z0-9_.@()\[\]-]+\/)*[A-Za-z0-9_.@()\[\]-]+\.(?:ts|tsx|js|jsx|mjs|cjs)$/.test(path)||path.split('/').some(x=>x==='..'||x==='.'))throw Error('Invalid source file');
   let file=root;
   for(const [i,part] of path.split('/').entries()){
    file=join(file,part);
    const st=lstatSync(file);if(i===path.split('/').length-1?!st.isFile():!st.isDirectory())throw Error('Nonregular source');
   }
   for(const op of storageClientOperations(readFileSync(file,'utf8'),storage.map(x=>x.name))){
    if(!clientOperations.has(op.name))clientOperations.set(op.name,[]);
    clientOperations.get(op.name).push({path,methods:op.methods});
   }
  }
 }
 const buckets=storage.map(({name,paths})=>({name,consumerPaths:paths,clientOperations:clientOperations.get(name)??[],evidence:all.flatMap(e=>e.bucketEvidence.filter(x=>x.name===name).map(x=>({path:e.path,source:e.source,...x}))),authorization:'not-certified'}));
 return {summary:{rpc:entries.length,priority:entries.filter(e=>e.priority==='priority-review').length,
  historicDefiner:entries.filter(e=>e.declarations.some(d=>d.source==='historical'&&d.security==='definer')).length,
  multipleRecognizedHistoricalSignatures:entries.filter(e=>e.recognizedHistoricalSignatures.length>1).length,
  explicitHistoricalPublicOrAnonGrant:entries.filter(e=>e.privileges.some(p=>p.source==='historical'&&p.action==='grant'&&p.knownRoles.some(x=>x==='public'||x==='anon'))).length,
  historicalRevoke:entries.filter(e=>e.privileges.some(p=>p.source==='historical'&&p.action==='revoke')).length,
  buckets:buckets.length,publicUrlClientBuckets:includeClientOperations?buckets.filter(b=>b.clientOperations.some(x=>x.methods.includes('getPublicUrl'))).length:null,bucketOnlyPolicyMarker:buckets.filter(b=>b.evidence.some(x=>x.kind==='policy-reference'&&x.bucketOnly)).length},
  entries,buckets,schemaWide:all.flatMap(e=>e.schemaWide.map(x=>({path:e.path,source:e.source,...x}))),
  limitations:'Static markers only: no effective permissions, order, owner, catalog, overload resolution, full SQL parser, object access or production state. Unknowns stay unknown. No SQL is executed.'};
}
