// No PostgREST requests. Collect only static Supabase calls on obvious client
// receivers in committed frontend/API source; explicitly omit dynamic columns,
// embedded select grammar, aliases, receiver aliases and split chains.
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
import {gitBlobSha} from '../release/candidate-sql-inventory.mjs';
const identifier=/^[a-z_][a-z0-9_]*$/;
const filters=new Set(['eq','neq','gt','gte','lt','lte','like','ilike','is','in','not','filter','contains','containedBy','overlaps','order']);
export function collectContracts(ts,root,revision){
 const files=execFileSync('git',['ls-tree','-r','-z',revision,'--','artifacts/tkd365pro/src','artifacts/api-server/src'],{cwd:root,encoding:'utf8',maxBuffer:10*1024*1024}).split('\0').filter(Boolean).map(row=>{const m=/^(100644|100755) blob ([a-f0-9]{40})\t(.+)$/.exec(row);if(!m)throw Error('Unexpected source tree entry');return {path:m[3],blob:m[2]};}).filter(e=>/\.(ts|tsx)$/.test(e.path)&&!e.path.endsWith('.d.ts'));
 const sites=[],unresolved={dynamicObject:0,dynamicSelection:0,complexSelection:0,dynamicColumn:0,dynamicWrite:0};
 const staticString=n=>n&&ts.isStringLiteralLike(n)?n.text:undefined;
 for(const {path:file,blob} of files){
  const bytes=readFileSync(join(root,file));if(gitBlobSha(bytes)!==blob)throw Error('Source tree changed');
  const source=bytes.toString('utf8');
  if(!/\.(?:from|rpc)\s*\(/.test(source))continue;
  const sf=ts.createSourceFile(file,source,ts.ScriptTarget.Latest,true,file.endsWith('.tsx')?ts.ScriptKind.TSX:ts.ScriptKind.TS);
  const visit=node=>{
   if(ts.isCallExpression(node)&&ts.isPropertyAccessExpression(node.expression)&&['from','rpc'].includes(node.expression.name.text)){
    const receiver=node.expression.expression.getText(sf);
    // Deliberately exclude storage and other objects .from() such as Array.
    if(/^(?:supabase|supabaseAdmin|adminSupabase|supabaseClient|client|db|serviceClient|userClient|authClient)$/.test(receiver)){
     const kind=node.expression.name.text==='from'?'table':'rpc',name=staticString(node.arguments[0]);
     if(!name||!identifier.test(name))unresolved.dynamicObject++;
     else{
      const cols=new Set(),operations=new Set();
      let rpcArgs=null;
      if(kind==='rpc'){
       const arg=node.arguments[1];
       if(!arg)rpcArgs=[];
       else if(ts.isObjectLiteralExpression(arg)&&arg.properties.every(p=>(ts.isPropertyAssignment(p)||ts.isShorthandPropertyAssignment(p))&&(ts.isIdentifier(p.name)||ts.isStringLiteral(p.name))))rpcArgs=arg.properties.map(p=>p.name.text).sort();
      }
      if(kind==='table'){
       let current=node;
       while(current.parent&&ts.isPropertyAccessExpression(current.parent)&&current.parent.expression===current&&ts.isCallExpression(current.parent.parent)&&current.parent.parent.expression===current.parent){
        const method=current.parent.name.text,args=current.parent.parent.arguments,value=staticString(args[0]);
        if(['insert','update','upsert','delete'].includes(method))operations.add(method);
        if(method==='select'){
         if(value===undefined)unresolved.dynamicSelection++;
         else if(value!=='*'){if(/^(?:\s*[a-z_][a-z0-9_]*\s*,)*\s*[a-z_][a-z0-9_]*\s*$/i.test(value))value.split(',').forEach(s=>cols.add(s.trim()));else unresolved.complexSelection++;}
        }else if(filters.has(method)){
         if(value&&identifier.test(value))cols.add(value);else unresolved.dynamicColumn++;
        }else if(['insert','update','upsert','match'].includes(method)){
         const obj=args[0];const objs=obj&&ts.isArrayLiteralExpression(obj)?obj.elements:[obj];
         for(const item of objs){if(item&&ts.isObjectLiteralExpression(item)){for(const p of item.properties){if((ts.isPropertyAssignment(p)||ts.isShorthandPropertyAssignment(p))&&p.name&&(ts.isIdentifier(p.name)||ts.isStringLiteral(p.name))&&identifier.test(p.name.text))cols.add(p.name.text);else unresolved.dynamicWrite++;}}else unresolved.dynamicWrite++;}
        }
        current=current.parent.parent;
       }
      }
      sites.push({file,line:sf.getLineAndCharacterOfPosition(node.getStart(sf)).line+1,kind,name,columns:[...cols].sort(),operations:[...operations].sort(),rpcArgs});
     }
    }
   }
   ts.forEachChild(node,visit);
  };
  visit(sf);
 }
 return {sites,unresolved};
}
export function compareContracts(contracts,catalog){
 const tables=new Map(Object.entries(catalog.tables)),rpcs=new Set(catalog.rpcs);
 const missingObjects=new Map(),missingColumns=new Map(),resolvedTables=new Set(),resolvedRpcs=new Set();
 let matchingSites=0,partialSites=0;
 for(const site of contracts.sites){
  const exists=site.kind==='table'?tables.has(site.name):rpcs.has(site.name);
  const siteRef={file:site.file,line:site.line};
  if(!exists){const key=site.kind+':'+site.name;if(!missingObjects.has(key))missingObjects.set(key,[]);missingObjects.get(key).push(siteRef);continue;}
  if(site.kind==='table')resolvedTables.add(site.name);else resolvedRpcs.add(site.name);
  const missing=site.columns.filter(c=>!(tables.get(site.name)??[]).includes(c));
  if(missing.length){partialSites++;for(const col of missing){const key=site.name+'.'+col;if(!missingColumns.has(key))missingColumns.set(key,[]);missingColumns.get(key).push(siteRef);}}
  else matchingSites++;
 }
 const format=map=>[...map].sort(([a],[b])=>a.localeCompare(b)).map(([name,sites])=>({name,sites}));
 return {scope:'static-literal-subset-not-runtime-compatibility',sites:contracts.sites.length,matchingSites,partialSites,matchedTables:[...resolvedTables].sort(),matchedRpcs:[...resolvedRpcs].sort(),missingObjects:format(missingObjects),missingColumns:format(missingColumns),unresolved:contracts.unresolved};
}
