// Opt-in operator tick; no default target, no production access or scheduler in rehearsal.
import {performance} from 'node:perf_hooks';
import {randomUUID} from 'node:crypto';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const outcomes=['responsive','limited','unavailable','unexpected','not_tested'];
const kinds=['public_probe','public_saturation','archive_backlog','blocked_jobs','expired_leases','quarantined_packages','integrity_mirror','integrity_archive','integrity_queue','exercise_stale'];
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
function origin(value){const u=new URL(value);if(u.protocol!=='https:'||u.username||u.password||u.pathname!=='/'||u.search||u.hash)throw Error('APPROVED_HTTPS_ORIGIN');return u.origin;}
async function smallJson(r){
 if(!r.headers.get('content-type')?.toLowerCase().startsWith('application/json')||!r.body)throw Error('RESPONSE');
 const reader=r.body.getReader();let size=0;const chunks=[];
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>4096)throw Error('RESPONSE');chunks.push(Buffer.from(value));}return JSON.parse(Buffer.concat(chunks).toString('utf8'));}
 finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
}
export async function probePublic(approvedOrigin,transport=fetch,clock=()=>performance.now()){
 if(!approvedOrigin)return {probe:'not_tested',ms:null};
 const u=origin(approvedOrigin),start=clock();
 const result=probe=>({probe,ms:Math.min(30000,Math.max(0,Math.ceil(clock()-start)))});
 try{
  const res=await transport(u+'/api/public/verify-document',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({p_category:'document',p_reference:randomUUID(),p_fingerprint:'0'.repeat(64),p_number:null}),credentials:'omit',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(5000)});
  if(res.status>=500){await res.body?.cancel();return result('unavailable');}
  const body=await smallJson(res);
  if(res.status===200&&exact(body,['status'])&&body.status==='unavailable')return result('responsive');
  if(res.status===429&&exact(body,['status'])&&body.status==='busy')return result('limited');
  return result('unexpected');
 }catch{return result('unavailable');}
}
export async function runMonitor(scan,probe){
 if(!exact(probe,['probe','ms'])||!outcomes.includes(probe.probe)||(probe.probe==='not_tested'?probe.ms!==null:!Number.isInteger(probe.ms)||probe.ms<0||probe.ms>30000))throw Error('PROBE');
 const r=await scan({p_probe:probe.probe,p_ms:probe.ms});
 if(!exact(r,['status','observation_id','alerts','seal'])||!['recorded','reused'].includes(r.status)||typeof r.observation_id!=='string'||!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(r.observation_id)||typeof r.seal!=='string'||!/^[a-f0-9]{64}$/.test(r.seal)||!Array.isArray(r.alerts)||r.alerts.length>kinds.length||new Set(r.alerts).size!==r.alerts.length||r.alerts.some(k=>!kinds.includes(k)))throw Error('MONITOR_RESPONSE');
 return r;
}
function claims(jwt){if(typeof jwt!=='string'||jwt.length>8192||jwt.split('.').length!==3)throw Error('JWT_ROLE');return JSON.parse(Buffer.from(jwt.split('.')[1],'base64url'));}
export function monitorConfig(env){
 if(env.TKD365_G36_ENABLED!=='true')throw Error('MONITOR_DISABLED');
 const url=origin(env.SUPABASE_URL),key=env.SUPABASE_ANON_KEY,jwt=env.TKD365_G36_MONITOR_JWT,role=claims(jwt);
 if(!key||key.length>8192||(!key.startsWith('sb_publishable_')&&claims(key).role!=='anon')||role.role!=='tkd365_g36_monitor'||!Number.isSafeInteger(role.exp)||role.exp<=Date.now()/1000)throw Error('JWT_ROLE');
 return {url,key,jwt,publicOrigin:env.TKD365_G36_PUBLIC_ORIGIN?origin(env.TKD365_G36_PUBLIC_ORIGIN):null};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  if(process.argv[2]!=='tick'||process.argv.length!==3)throw Error('USAGE');
  const c=monitorConfig(process.env),probe=await probePublic(c.publicOrigin);
  const r=await runMonitor(async args=>{
   const res=await fetch(c.url+'/rest/v1/rpc/phase393a_g36_scan',{method:'POST',headers:{'content-type':'application/json',apikey:c.key,authorization:'Bearer '+c.jwt},body:JSON.stringify(args),redirect:'error',credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(15000)});
   if(!res.ok){await res.body?.cancel();throw Error('SCAN_FAILED');}return smallJson(res);
  },probe);console.log(JSON.stringify(r));
 }catch{console.error('G36 monitor failed; independent heartbeat alert required.');process.exitCode=1;}
}
