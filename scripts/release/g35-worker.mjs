// Candidate bounded worker, explicitly launched by an authorized archive station.
// No provider access during tests; never load this module in the public API.
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {prepareSpool,finalizeSpool,validateClaim,readBoundedFile} from './g35-archive-job.mjs';
import {loadPolicy} from './g34-trust-chain.mjs';
const methods=new Set(['discover','claim','prepare','defer','anchor_status','complete']);
const HEX=/^[a-f0-9]{64}$/;
const fail=code=>{throw Error(code);};
const safeCount=n=>Number.isInteger(n)&&n>=0&&n<=20;
export function workerConfig(env,now=Date.now()){
 try{
  const u=new URL(env.SUPABASE_URL??''),key=env.SUPABASE_ANON_KEY,token=env.TKD365_G35_WORKER_JWT;
  if(u.protocol!=='https:'||u.username||u.password||u.pathname!=='/'||u.search||u.hash||!key||/[\r\n]/.test(key)||typeof token!=='string'||token.length>8192||!/^[-\w]+\.[-\w]+\.[-\w]+$/.test(token))return null;
  if(key.startsWith('sb_secret_'))return null;
  if(/^[-\w]+\.[-\w]+\.[-\w]+$/.test(key)){const api=JSON.parse(Buffer.from(key.split('.')[1],'base64url'));if(api.role!=='anon')return null;}
  const b=JSON.parse(Buffer.from(token.split('.')[1],'base64url'));
  if(b.role!=='tkd365_g35_worker'||!Number.isSafeInteger(b.exp)||b.exp<=now/1000)return null;
  return {origin:u.origin,key,token};
 }catch{return null;}
}
export function createWorkerRpc(config,transport=fetch){
 if(!config)fail('CONFIG');
 return async(name,args)=>{
  if(!methods.has(name))fail('RPC_SCOPE');
  const res=await transport(config.origin+'/rest/v1/rpc/phase393a_g35_'+name,{
   method:'POST',headers:{'content-type':'application/json',apikey:config.key,authorization:'Bearer '+config.token},body:JSON.stringify(args),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(30000)
  });
  if(!res.ok||!res.body||Number(res.headers.get('content-length')??0)>20*1024*1024){await res.body?.cancel();fail('RPC_UNAVAILABLE');}
  const reader=res.body.getReader(),chunks=[];let size=0;
  try{for(;;){const part=await reader.read();if(part.done)break;size+=part.value.byteLength;if(size>20*1024*1024){await reader.cancel();fail('RPC_BOUND');}chunks.push(part.value);}
   return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  }finally{reader.releaseLock();}
 };
}
// One tick = bounded discovery and one lease. No automatic retry of ambiguous writes.
export async function runArchiveCycle(rpc,local,now=Date.now()){
 const from=local.backfillFrom;
 if(from!==undefined&&(typeof from!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:00:00Z$/.test(from)||!Number.isFinite(Date.parse(from))))fail('BACKFILL_WINDOW');
 const discovered=await rpc('discover',{p_limit:20,...(from===undefined?{}:{p_from:from})});if(!safeCount(discovered))fail('DISCOVERY_REPLY');
 const claim=await rpc('claim',{});
 if(claim&&Object.keys(claim).length===1&&['idle','blocked'].includes(claim.status))return {state:claim.status,discovered};
 const c=validateClaim(claim,claim?.phase,now);if(!['prepare','attest'].includes(c.phase))fail('PHASE');
 const lease={p_job:c.job_id,p_lease:c.lease_id};
 const defer=async(outcome,extra={})=>{const seal=await rpc('defer',{...lease,p_outcome:outcome,...extra});if(typeof seal!=='string'||!HEX.test(seal))fail('DEFERRAL_REPLY');return {state:outcome,queue_state:((c.attempt>=6&&!(c.phase==='prepare'&&outcome==='awaiting_timestamp'))||['trust_review','custody_review'].includes(outcome))?'blocked':'deferred',discovered};};
 if(c.phase==='prepare'){
  const archive=await rpc('prepare',lease);
  let handoff;try{handoff=await local.prepare(c,archive);}catch{return defer('trust_review');}
  if(!handoff||handoff.job_id!==c.job_id||!HEX.test(handoff.manifest_sha256??'')||!HEX.test(handoff.spool_sha256??'')||handoff.state!=='awaiting_timestamp')return defer('trust_review');
  return defer('awaiting_timestamp',{p_manifest:handoff.manifest_sha256,p_spool:handoff.spool_sha256});
 }
 let response;try{response=await local.response(c);}catch{return defer('custody_review');}
 if(response===null)return defer('awaiting_timestamp');
 let evidence;try{evidence=await local.finalize(c,response);}catch{return defer('custody_review');}
 if(!evidence||evidence.job_id!==c.job_id||evidence.spool_sha256!==c.spool_sha256||evidence.manifest_sha256!==c.manifest_sha256||evidence.hour!==c.hour||evidence.copies_verified!==2||evidence.state!=='awaiting_independent_anchor'||!HEX.test(evidence.package_sha256??''))return defer('custody_review');
 // Hand over independently verifiable evidence BEFORE checking the SQL anchor.
 // No worker privilege can create this G34 anchor.
 try{await local.handoff(evidence);}catch{return defer('custody_review');}
 const status=await rpc('anchor_status',{...lease,p_package:evidence.package_sha256});
 if(status==='pending')return defer('awaiting_anchor');
 if(status==='blocked')return defer('trust_review');
 if(status!=='eligible')fail('ANCHOR_STATUS');
 const seal=await rpc('complete',{...lease,p_package:evidence.package_sha256});if(typeof seal!=='string'||!HEX.test(seal))fail('COMPLETION_REPLY');return {state:'completed',discovered};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  if(process.argv.length!==3||process.argv[2]!=='tick')fail('COMMAND');
  const env=process.env,config=workerConfig(env);
  // Explicit opt-in by the operator at the dedicated station, not by the public web process.
  if(env.TKD365_G35_ENABLED!=='true'||!config)fail('CONFIG');
  const required=name=>{const v=env[name];if(!v)fail('CONFIG');return v;};
  const bounded=readBoundedFile;
  const pol=loadPolicy(bounded(required('TKD365_G35_POLICY_FILE'),256*1024),required('TKD365_G35_POLICY_SHA'));
  const ledger=JSON.parse(bounded(required('TKD365_G35_LEDGER_FILE'),80*1024*1024));const head=required('TKD365_G35_LEDGER_HEAD');
  const spool=required('TKD365_G35_SPOOL'),responseDir=required('TKD365_G35_TSA_INBOX'),primary=required('TKD365_G35_PRIMARY'),secondary=required('TKD365_G35_SECONDARY');
  const local={
   backfillFrom:env.TKD365_G35_BACKFILL_FROM,
   prepare:(c,a)=>prepareSpool(c,a,bounded(required('TKD365_G35_ARCHIVE_KEY_FILE'),65536),pol,ledger,head,required('TKD365_G35_TSA_ID'),spool),
   response:c=>{const tryRead=path=>{try{return bounded(path,65536);}catch(e){if(e.code==='ENOENT')return null;throw e;}};
    const prior=tryRead(join(spool,c.job_id+'.response.tsr')),incoming=tryRead(join(responseDir,c.job_id+'.tsr'));
    if(prior&&incoming&&!prior.equals(incoming))fail('RESPONSE_CONFLICT');return prior??incoming;},
   finalize:(c,r)=>finalizeSpool(c,r,pol,ledger,head,spool,primary,secondary),
   // Only metadata; package is already in both protected replica locations.
   handoff:e=>console.log(JSON.stringify({attestation_required:true,anchor:e})),
  };
  console.log(JSON.stringify(await runArchiveCycle(createWorkerRpc(config),local)));
 }catch{console.error('G35 : cycle interrompu ou refusé. Examiner le registre et attendre la reprise du bail ; aucune relance automatique.');process.exitCode=1;}
}
