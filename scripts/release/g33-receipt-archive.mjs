// Offline technical signature. No external network, no private keys in the repository.
import {createHash,createPrivateKey,createPublicKey,sign,verify} from 'node:crypto';
import {readFileSync,writeFileSync,statSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const sha=s=>createHash('sha256').update(s).digest('hex');
const hex=/^[0-9a-f]{64}$/;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const exact=(o,k)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const time=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString()===s.replace('Z','.000Z');
const fail=()=>{throw Error('Archive ou clé non conforme');};
export function validateManifest(manifest,digest){
 if(typeof manifest!=='string'||Buffer.byteLength(manifest)>8388608||!hex.test(digest)||sha(manifest)!==digest)fail();
 const m=JSON.parse(manifest);
 if(!exact(m,['schema','hour','sealed_at','count','receipts'])||m.schema!=='tkd365.g33.receipt-archive.v1'||!time(m.hour)||!m.hour.endsWith(':00:00Z')||!time(m.sealed_at)||Date.parse(m.sealed_at)<Date.parse(m.hour)+3600000||!Array.isArray(m.receipts)||m.count!==m.receipts.length||m.count<1||m.count>10000)fail();
 let prior='';const ids=new Set();
 for(const r of m.receipts){
  if(!exact(r,['id','checked_at','kind','document_state','period','version','proof_commitment','seal_sha256'])||typeof r.id!=='string'||!uuid.test(r.id)||ids.has(r.id)||!time(r.checked_at)||Date.parse(r.checked_at)<Date.parse(m.hour)||Date.parse(r.checked_at)>=Date.parse(m.hour)+3600000||typeof r.proof_commitment!=='string'||!hex.test(r.proof_commitment)||typeof r.seal_sha256!=='string'||!hex.test(r.seal_sha256)||r.checked_at+r.id<=prior)fail();
  if(r.kind==='license'){if(r.document_state!=='issued'||!['not_started','within_dates','elapsed'].includes(r.period)||r.version!==null)fail();}
  else if(!['diplome_grade','diplome_medaille','attestation_participation','pv_resultats'].includes(r.kind)||!['current','superseded','revoked'].includes(r.document_state)||r.period!==null||!Number.isSafeInteger(r.version)||r.version<1)fail();
  ids.add(r.id);prior=r.checked_at+r.id;
 }
 return m;
}
function keyId(key){if(key.asymmetricKeyType!=='ed25519')fail();return sha(key.export({type:'spki',format:'der'}));}
const bytes=(digest,manifest)=>Buffer.from('TKD365-G33-ARCHIVE-v1\0'+digest+'\0'+manifest,'utf8');
export function signArchive(archive,privatePem,expectedKeyId){
 if(!exact(archive,['status','manifest','sha256','receipt_count','hour'])||archive.status!=='sealed')fail();
 const m=validateManifest(archive.manifest,archive.sha256);
 if(m.count!==archive.receipt_count||m.hour!==archive.hour)fail();
 const key=createPrivateKey(privatePem),id=keyId(createPublicKey(key));if(id!==expectedKeyId)fail();
 return {schema:'tkd365.g33.signed-archive.v1',manifest:archive.manifest,sha256:archive.sha256,key_id:id,signature:sign(null,bytes(archive.sha256,archive.manifest),key).toString('base64url')};
}
export function verifyArchive(envelope,publicPem,expectedKeyId){
 if(!exact(envelope,['schema','manifest','sha256','key_id','signature'])||envelope.schema!=='tkd365.g33.signed-archive.v1'||envelope.key_id!==expectedKeyId||typeof envelope.signature!=='string'||!/^[-\w]{86}$/.test(envelope.signature))fail();
 const m=validateManifest(envelope.manifest,envelope.sha256);
 const key=createPublicKey(publicPem),sig=Buffer.from(envelope.signature,'base64url');
 if(keyId(key)!==expectedKeyId||sig.toString('base64url')!==envelope.signature||!verify(null,bytes(envelope.sha256,envelope.manifest),key,sig))fail();
 return {hour:m.hour,receipt_count:m.count,key_id:expectedKeyId,sha256:envelope.sha256};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  const [cmd,input,...args]=process.argv.slice(2);if(!input||statSync(input).size>20*1024*1024)fail();
  const data=JSON.parse(readFileSync(input,'utf8'));
  if(cmd==='sign'&&args.length===3){const [output,key,id]=args;writeFileSync(output,JSON.stringify(signArchive(data,readFileSync(key),id))+'\n',{flag:'wx',mode:0o600});console.log('Archive signée');}
  else if(cmd==='verify'&&args.length===2){const [key,id]=args;console.log(JSON.stringify(verifyArchive(data,readFileSync(key),id)));}
  else fail();
 }catch{console.error('Échec de traitement de l’archive.');process.exitCode=1;}
}
