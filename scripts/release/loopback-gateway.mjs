// Isolated rehearsal only: verified fixture web files and one fixed loopback
// API destination. Not a production proxy and never a candidate server.
import { createServer, request as httpRequest } from 'node:http';
import { lstat, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { verifyHandoff } from './release-handoff.mjs';

const HOST='127.0.0.1', MAX_BODY=1024*1024;
const HOP=new Set(['connection','keep-alive','proxy-authenticate','proxy-authorization','te','trailer','transfer-encoding','upgrade']);
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.json':'application/json','.webmanifest':'application/manifest+json','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.avif':'image/avif','.gif':'image/gif','.ico':'image/x-icon','.woff2':'font/woff2','.woff':'font/woff','.txt':'text/plain; charset=utf-8','.pdf':'application/pdf'};
const apiMethods=new Set(['GET','HEAD','POST','PUT','PATCH','DELETE','OPTIONS']);
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const forbidden=/^\/(?:rest\/v1|auth\/v1|storage\/v1|functions\/v1|graphql\/v1)(?:\/|$)/i;

export function routeFixtureRequest(target,method,files){
  if(typeof target!=='string'||target.length>8192||!target.startsWith('/')||target.startsWith('//')||/[\\\x00-\x20\x7f#]/.test(target))return {status:400};
  const q=target.indexOf('?'),raw=q<0?target:target.slice(0,q);
  // Refuse ambiguous encoded delimiters and double decoding before URL parsing
  // could normalize them; the query is retained verbatim for the upstream.
  if(/%(?:2e|2f|5c|25|00|3f|23)/i.test(raw)||raw.includes('//'))return {status:400};
  let decoded;
  try{decoded=decodeURIComponent(raw);}catch{return {status:400};}
  if(/[\\\x00-\x1f\x7f]/.test(decoded)||decoded.split('/').some(p=>p.startsWith('.')))return {status:404};
  if(forbidden.test(decoded))return {status:404};
  if(/^\/api(?:\/|$)/i.test(decoded)){
    if(!apiMethods.has(method))return {status:405};
    return {api:true,target};
  }
  if(!['GET','HEAD'].includes(method))return {status:405};
  const relative=decoded.slice(1);
  if(relative&&files.has(relative))return {file:relative};
  if(decoded==='/')return {file:'index.html'};
  if(/^\/assets(?:\/|$)/i.test(decoded)||path.posix.extname(decoded)||decoded.endsWith('/')&&path.posix.extname(decoded.slice(0,-1)))return {status:404};
  return {file:'index.html'};
}

function cleanHeaders(headers){
  const nominated=new Set(String(headers.connection??'').toLowerCase().split(',').map(v=>v.trim()));
  return Object.fromEntries(Object.entries(headers).filter(([k,v])=>v!==undefined&&!HOP.has(k.toLowerCase())&&!nominated.has(k.toLowerCase())));
}
export function fixtureUpstreamHeaders(headers,authority,bodyLength){
  const result=cleanHeaders(headers);
  for(const key of Object.keys(result)){
    if(/^(?:host|content-length|expect|forwarded|x-forwarded-.*|x-real-ip|via)$/i.test(key))delete result[key];
  }
  return {...result,host:authority,'x-forwarded-host':authority,'x-forwarded-proto':'http','x-forwarded-for':HOST,'content-length':String(bodyLength)};
}
function reply(res,status,body=''){
  if(res.headersSent){res.destroy();return;}
  res.writeHead(status,{'content-type':'text/plain; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'});
  res.end(body);
}
async function boundedBody(req){
  const claimed=Number(req.headers['content-length']??0);
  if(!Number.isSafeInteger(claimed)||claimed<0||claimed>MAX_BODY){req.resume();return null;}
  const chunks=[];let size=0;
  for await(const chunk of req.iterator({destroyOnReturn:false})){
    size+=chunk.length;if(size>MAX_BODY){req.resume();return null;}
    chunks.push(chunk);
  }
  return Buffer.concat(chunks,size);
}
async function proxy(req,res,route,port,authority){
  let body;
  try{body=await boundedBody(req);}catch{return reply(res,400);}
  if(body===null)return reply(res,413);
  const opts={hostname:HOST,port,path:route.target,method:req.method,headers:fixtureUpstreamHeaders(req.headers,authority,body.length),agent:false};
  const upstream=httpRequest(opts,response=>{
    const headers=cleanHeaders(response.headers);
    delete headers['cache-control'];delete headers['expires'];delete headers['content-length']; // Node frames the streamed response
    res.writeHead(response.statusCode??502,{...headers,'cache-control':'no-store','x-content-type-options':'nosniff'});
    response.on('error',()=>res.destroy());
    response.pipe(res);
  });
  upstream.setTimeout(3000,()=>upstream.destroy(new Error('Fixture timeout')));
  upstream.on('error',()=>reply(res,502,'API indisponible (recette locale)'));
  res.on('close',()=>{if(!res.writableEnded)upstream.destroy();});
  upstream.end(body);
}

/** Only accepts the previously verified synthetic handoff, verified again
 * before bind. Each served file must be present and still match its inventory. */
export async function startFixtureGateway({directory,trustedManifest,revision,apiPort}){
  if(!Number.isSafeInteger(apiPort)||apiPort<1||apiPort>65535)throw new Error('Fixture loopback port required');
  await verifyHandoff({directory,trustedManifest,revision,mode:'fixture'});
  const web=path.resolve(directory,'web');
  const files=new Map(trustedManifest.web.files.map(f=>[f.path,f]));
  let authority;
  const server=createServer(async(req,res)=>{
    try{
      const route=routeFixtureRequest(req.url,req.method,files);
      if(route.status)return reply(res,route.status);
      if(route.api)return await proxy(req,res,route,apiPort,authority);
      const record=files.get(route.file);
      if(!record)return reply(res,404);
      const file=path.join(web,record.path);
      const info=await lstat(file);
      if(!info.isFile()||info.isSymbolicLink()||info.size!==record.bytes)return reply(res,503);
      const bytes=await readFile(file);
      if(bytes.length!==record.bytes||digest(bytes)!==record.sha256)return reply(res,503);
      res.writeHead(200,{'content-type':mime[path.extname(file).toLowerCase()]??'application/octet-stream',
        'content-length':String(bytes.length),'cache-control':'no-cache, must-revalidate','x-content-type-options':'nosniff'});
      res.end(req.method==='HEAD'?undefined:bytes);
    }catch{reply(res,503);}
  });
  server.requestTimeout=10000;server.headersTimeout=5000;
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,HOST,resolve);});
  authority=HOST+':'+server.address().port;
  return {origin:'http://'+authority,async close(){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}};
}
