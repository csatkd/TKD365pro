// G33 public transport: never trusts browser credentials or forwarded IP claims.
import { createHmac } from 'node:crypto';
import { isIP } from 'node:net';

type Args={p_category:'license'|'document';p_reference:string;p_fingerprint:string;p_number:string|null};
type Config={url:string;apiKey:string;jwt:string;rateKey:Buffer;proxies:Set<string>};
type Reply={status:number;body:Record<string,unknown>;retryAfter?:number};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const hash=/^[0-9a-f]{64}$/;
const unavailable=(status=503):Reply=>({status,body:{status:'unavailable'}});
const busy=():Reply=>({status:429,body:{status:'busy'},retryAfter:60});
function object(v:unknown):v is Record<string,unknown>{return !!v&&typeof v==='object'&&!Array.isArray(v);}
function exact(v:Record<string,unknown>,keys:string[]){return Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));}
export function canonicalAddress(value:unknown):string|null {
 if(typeof value!=='string'||value.length>64||value.includes('%')||!isIP(value))return null;
 if(isIP(value)===4)return value;
 let ip=value.toLowerCase();
 if(ip.includes('.')){
  const point=ip.lastIndexOf(':');const nums=ip.slice(point+1).split('.').map(Number);
  ip=ip.slice(0,point+1)+((nums[0]!<<8)|nums[1]!).toString(16)+':'+((nums[2]!<<8)|nums[3]!).toString(16);
 }
 const [left='',right='']=ip.split('::');
 const a=left?left.split(':'):[],b=right?right.split(':'):[];
 const parts=(ip.includes('::')?[...a,...Array(8-a.length-b.length).fill('0'),...b]:a).map(n=>parseInt(n,16));
 if(parts.slice(0,5).every(n=>n===0)&&parts[5]===65535)return [parts[6]!>>8,parts[6]!&255,parts[7]!>>8,parts[7]!&255].join('.');
 return parts.map(n=>n.toString(16).padStart(4,'0')).join(':');
}
export function sourceAddress(socket:unknown,header:unknown,proxies:Set<string>):string|null{
 const direct=canonicalAddress(socket);if(!direct)return null;
 return proxies.has(direct)?canonicalAddress(header):direct;
}
export function sourceKey(address:string,key:Buffer,now:number):string{
 const scope=address.includes(':')?address.split(':').slice(0,4).join(':')+'/64':address;
 return createHmac('sha256',key).update('tkd365:g33:'+new Date(now).toISOString().slice(0,10)+':'+scope).digest('hex');
}
export function parseGatewayConfig(env:NodeJS.ProcessEnv,now=Date.now()):Config|null{
 try{
  const url=new URL(env.SUPABASE_URL??'');
  const apiKey=env.SUPABASE_ANON_KEY??'',jwt=env.TKD365_PUBLIC_VERIFY_GATEWAY_JWT??'',secret=env.TKD365_PUBLIC_VERIFY_RATE_KEY??'';
  if(url.protocol!=='https:'||url.username||url.password||url.pathname!=='/'||url.search||url.hash||!apiKey||/[\r\n]/.test(apiKey)||jwt.length>8192||!/^[-\w]+\.[-\w]+\.[-\w]+$/.test(jwt)||!/^[-\w]{43,128}$/.test(secret))return null;
  const rateKey=Buffer.from(secret,'base64url');if(rateKey.length<32||rateKey.toString('base64url')!==secret)return null;
  const payload=JSON.parse(Buffer.from(jwt.split('.')[1]!,'base64url').toString('utf8'));
  if(payload.role!=='tkd365_g33_gateway'||!Number.isSafeInteger(payload.exp)||payload.exp<=now/1000)return null;
  const entries=(env.TKD365_PUBLIC_VERIFY_TRUSTED_PROXIES??'').split(',').map(x=>x.trim()).filter(Boolean);
  if(entries.length>16)return null;
  const proxies=new Set<string>();
  for(const entry of entries){const addr=canonicalAddress(entry);if(!addr)return null;proxies.add(addr);}
  return {url:url.origin,apiKey,jwt,rateKey,proxies};
 }catch{return null;}
}
export function parseArgs(value:unknown):Args|null{
 if(!object(value)||!exact(value,['p_category','p_reference','p_fingerprint','p_number']))return null;
 const {p_category,p_reference,p_fingerprint,p_number}=value;
 if((p_category!=='license'&&p_category!=='document')||typeof p_reference!=='string'||!uuid.test(p_reference)||typeof p_fingerprint!=='string'||!hash.test(p_fingerprint))return null;
 if(p_category==='license'?(typeof p_number!=='string'||p_number.length<1||p_number.length>120||Buffer.byteLength(p_number)>480||p_number.includes('\0')):p_number!==null)return null;
 return {p_category,p_reference,p_fingerprint,p_number:p_number as string|null};
}
export function parsePublicReply(v:unknown):Record<string,unknown>|null{
 if(!object(v))return null;
 if((v.status==='busy'||v.status==='unavailable')&&exact(v,['status']))return {status:v.status};
 if(!exact(v,['status','kind','document_state','period','version','checked_at','receipt_id','seal','current_entitlement_verified'])||v.status!=='verified'||v.current_entitlement_verified!==false||
 typeof v.checked_at!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(v.checked_at)||!Number.isFinite(Date.parse(v.checked_at))||typeof v.receipt_id!=='string'||!uuid.test(v.receipt_id)||typeof v.seal!=='string'||!hash.test(v.seal))return null;
 if(v.kind==='license'){
  if(v.document_state!=='issued'||v.version!==null||typeof v.period!=='string'||!['not_started','within_dates','elapsed'].includes(v.period))return null;
 }else if(typeof v.kind!=='string'||!['diplome_grade','diplome_medaille','attestation_participation','pv_resultats'].includes(v.kind)||typeof v.document_state!=='string'||!['current','superseded','revoked'].includes(v.document_state)||v.period!==null||typeof v.version!=='number'||!Number.isSafeInteger(v.version)||v.version<=0)return null;
 return v;
}
async function readLimited(response:Response):Promise<unknown>{
 if(!response.ok||!response.body||Number(response.headers.get('content-length')??0)>4096){await response.body?.cancel();throw Error('Unavailable');}
 const reader=response.body.getReader();const chunks:Uint8Array[]=[];let bytes=0;
 try{for(;;){const next=await reader.read();if(next.done)break;bytes+=next.value.byteLength;if(bytes>4096){await reader.cancel();throw Error('Unavailable');}chunks.push(next.value);}
 return JSON.parse(Buffer.concat(chunks).toString('utf8'));}finally{reader.releaseLock();}
}
export class PublicVerificationGateway{
 private inflight=0;private errors=0;private openUntil=0;private probing=false;
 private sources=new Map<string,{minute:number;hits:number}>();
 private transport:typeof fetch;private clock:()=>number;
 constructor(transport:typeof fetch=fetch,clock:()=>number=Date.now){this.transport=transport;this.clock=clock;}
 async verify(config:Config|null,socket:unknown,claimed:unknown,payload:unknown):Promise<Reply>{
  const args=parseArgs(payload);if(!args)return unavailable(400);
  if(!config)return unavailable();
  const addr=sourceAddress(socket,claimed,config.proxies);if(!addr)return unavailable();
  const now=this.clock(),key=sourceKey(addr,config.rateKey,now),minute=Math.floor(now/60000);
  if(now<this.openUntil||this.probing||this.inflight>=24)return {...unavailable(),retryAfter:15};
  const current=this.sources.get(key);
  if(current?.minute===minute&&current.hits>=24)return busy();
  if(this.sources.size>=4096){for(const [k,v] of this.sources)if(v.minute!==minute)this.sources.delete(k);if(this.sources.size>=4096&&!this.sources.has(key))return busy();}
  this.sources.set(key,{minute,hits:current?.minute===minute?current.hits+1:1});
  const probe=this.openUntil!==0;if(probe)this.probing=true;
  this.inflight++;
  try{
   const response=await this.transport(config.url+'/rest/v1/rpc/phase393a_g33_verify',{
    method:'POST',headers:{'content-type':'application/json',apikey:config.apiKey,authorization:'Bearer '+config.jwt},
    body:JSON.stringify({p_source_key:key,...args}),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(5000),
   });
   const result=parsePublicReply(await readLimited(response));if(!result)throw Error('Unavailable');
   this.errors=0;this.openUntil=0;
   return result.status==='busy'?busy():{status:200,body:result};
  }catch{
   if(++this.errors>=3||probe)this.openUntil=this.clock()+15000;
   return {...unavailable(),retryAfter:15};
  }finally{this.inflight--;if(probe)this.probing=false;}
 }
}
