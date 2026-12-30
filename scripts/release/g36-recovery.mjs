// Isolated recovery exercise. Independent pins are operator inputs, never retrieved from the backup.
import {constants,openSync,closeSync,writeFileSync,fsyncSync,mkdirSync,realpathSync,statSync} from 'node:fs';
import {resolve,dirname,basename,join,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {performance} from 'node:perf_hooks';
import {digest,loadPolicy,verifyLedger,verifyPackage,ZERO} from './g34-trust-chain.mjs';
import {readBoundedFile as read} from './g35-archive-job.mjs';
const K=1024,M=K*K,MAX=20*M;
const fail=code=>{throw Error(code);};
const exact=(v,ks)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===ks.length&&ks.every(k=>Object.hasOwn(v,k));
const hash=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const uuid=s=>typeof s==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(s);
const integer=(n,max)=>Number.isSafeInteger(n)&&n>=0&&n<=max;
const utc=s=>typeof s==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().replace('.000Z','Z')===s;
const hour=s=>utc(s)&&s.endsWith(':00:00Z');
const bytes=o=>Buffer.from(JSON.stringify(o));
function pinned(raw,pin,max){if(!Buffer.isBuffer(raw)||raw.length>max||!hash(pin)||digest(raw)!==pin)fail('INDEPENDENT_PIN');return JSON.parse(raw);}
export function validateInventory(raw,pin){
 const i=pinned(raw,pin,256*K);
 if(!exact(i,['schema','id','from','until','captured_at','ledger_head','expected_count','missing_eligible_hours','packages'])||i.schema!=='tkd365.g36.inventory.v1'||!uuid(i.id)||!hour(i.from)||!hour(i.until)||!utc(i.captured_at)||i.captured_at<i.until||i.until<=i.from||Date.parse(i.until)-Date.parse(i.from)>86400000||!hash(i.ledger_head)||!integer(i.expected_count,200)||!integer(i.missing_eligible_hours,(Date.parse(i.until)-Date.parse(i.from))/3600000)||!Array.isArray(i.packages)||i.packages.length!==i.expected_count)fail('INVENTORY_SHAPE');
 const seen=new Set();let last='';
 for(const x of i.packages){
  if(!exact(x,['hour','package_sha256','manifest_sha256','key_id','receipt_count','eligibility'])||!hour(x.hour)||x.hour<i.from||x.hour>=i.until||!hash(x.package_sha256)||!hash(x.manifest_sha256)||!hash(x.key_id)||!integer(x.receipt_count,2147483647)||x.receipt_count===0||!['eligible','quarantined'].includes(x.eligibility)||seen.has(x.package_sha256)||x.hour+x.package_sha256<=last)fail('INVENTORY_ITEM');
  last=x.hour+x.package_sha256;seen.add(x.package_sha256);
 }
 return i;
}
function dir(p){const r=realpathSync(p);if(!statSync(r).isDirectory())fail('DIRECTORY');return r;}
const within=(a,b)=>a===b||a.startsWith(b+sep);
function newDir(path,excluded){
 const parent=dir(dirname(resolve(path))),dest=join(parent,basename(path));
 if(excluded.some(s=>within(dest,s)||within(s,dest)))fail('ISOLATION');
 mkdirSync(dest,{mode:0o700});return dest;
}
function syncDir(path){const fd=openSync(path,constants.O_RDONLY|constants.O_DIRECTORY);try{fsyncSync(fd);}finally{closeSync(fd);}}
function put(path,raw){const fd=openSync(path,constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|constants.O_NOFOLLOW,0o600);try{writeFileSync(fd,raw);fsyncSync(fd);}finally{closeSync(fd);}syncDir(dirname(path));}
function sub(root,name){const p=join(root,name);mkdirSync(p,{mode:0o700});syncDir(root);return p;}
function stateOf(x,state){const s=state.keys.get(x.key_id)?.state;if(!s)fail('UNKNOWN_KEY');return s==='revoked'?'quarantined':'eligible';}
function exactPackage(raw,x,ledger,policy,head,now){
 if(digest(raw)!==x.package_sha256)fail('PACKAGE_ANCHOR');
 const v=verifyPackage(raw,ledger,policy,head,x.package_sha256,now);
 for(const k of ['hour','receipt_count','manifest_sha256','key_id','package_sha256'])if(v[k]!==x[k])fail('INVENTORY_BINDING');
}
function fileName(x){return x.package_sha256+'.json';}
export function backupSnapshot(rawInventory,inventoryPin,rawPolicy,policyPin,rawLedger,head,primary,secondary,destination,now=Date.now()){
 const i=validateInventory(rawInventory,inventoryPin);if(i.ledger_head!==head)fail('INVENTORY_HEAD');
 const policy=loadPolicy(rawPolicy,policyPin),ledger=JSON.parse(rawLedger),state=verifyLedger(ledger,policy,head,now);
 const a=dir(primary),b=dir(secondary);if(within(a,b)||within(b,a))fail('REPLICA_ISOLATION');
 const out=newDir(destination,[a,b]),packages=sub(out,'packages'),items=[];
 for(const x of i.packages){
  if(stateOf(x,state)!==x.eligibility)fail('INVENTORY_KEY_STATE');
  let raw,source;
  for(const [name,root] of [['primary',a],['secondary',b]]){
   try{const candidate=read(join(root,fileName(x)),MAX);if(digest(candidate)!==x.package_sha256)fail('PACKAGE_ANCHOR');
    if(x.eligibility==='eligible')exactPackage(candidate,x,ledger,policy,head,now);
    raw=candidate;source=name;break;
   }catch{/* try independent replica; no sensitive error detail */}
  }
  if(!raw)fail('BACKUP_INCOMPLETE');
  put(join(packages,fileName(x)),raw);items.push({package_sha256:x.package_sha256,source,eligibility:x.eligibility});
 }
 put(join(out,'inventory.json'),rawInventory);put(join(out,'policy.json'),rawPolicy);put(join(out,'ledger.json'),rawLedger);
 const manifest=bytes({schema:'tkd365.g36.backup.v1',inventory_sha256:inventoryPin,policy_sha256:policyPin,ledger_file_sha256:digest(rawLedger),ledger_head:head,packages:items});
 put(join(out,'manifest.json'),manifest);syncDir(dirname(out));return {backup_sha256:digest(manifest),expected_count:i.expected_count};
}
export function restoreSnapshot(backup,backupPin,inventoryPin,currentPolicyRaw,currentPolicyPin,currentLedgerRaw,currentHead,destination,runId,now=Date.now()){
 const start=performance.now();if(!uuid(runId))fail('RUN_ID');
 const root=dir(backup),m=pinned(read(join(root,'manifest.json'),256*K),backupPin,256*K);
 if(!exact(m,['schema','inventory_sha256','policy_sha256','ledger_file_sha256','ledger_head','packages'])||m.schema!=='tkd365.g36.backup.v1'||m.inventory_sha256!==inventoryPin||!hash(m.policy_sha256)||!hash(m.ledger_file_sha256)||!hash(m.ledger_head)||!Array.isArray(m.packages))fail('BACKUP_MANIFEST');
 const i=validateInventory(read(join(root,'inventory.json'),256*K),inventoryPin);
 if(i.ledger_head!==m.ledger_head||i.packages.length!==m.packages.length)fail('BACKUP_BINDING');
 for(let n=0;n<i.packages.length;n++){const a=m.packages[n],x=i.packages[n];if(!exact(a,['package_sha256','source','eligibility'])||a.package_sha256!==x.package_sha256||a.eligibility!==x.eligibility||!['primary','secondary'].includes(a.source))fail('BACKUP_BINDING');}
 const savedPolicy=loadPolicy(read(join(root,'policy.json'),256*K),m.policy_sha256),savedLedger=pinned(read(join(root,'ledger.json'),80*M),m.ledger_file_sha256,80*M);
 const old=verifyLedger(savedLedger,savedPolicy,m.ledger_head,now);
 const policy=loadPolicy(currentPolicyRaw,currentPolicyPin),ledger=JSON.parse(currentLedgerRaw),current=verifyLedger(ledger,policy,currentHead,now);
 if(current.sequence<old.sequence||(old.sequence?digest(bytes(current.events[old.sequence-1])):ZERO)!==old.head)fail('LEDGER_ROLLBACK');
 const out=newDir(destination,[root]),verified=sub(out,'verified'),quarantine=sub(out,'quarantine'),packDir=dir(join(root,'packages'));
 if(packDir!==join(root,'packages'))fail('REPLICA_ISOLATION');
 let v=0,q=0,f=0;
 for(const x of i.packages){
  try{
   const raw=read(join(packDir,fileName(x)),MAX);if(digest(raw)!==x.package_sha256||stateOf(x,old)!==x.eligibility)fail('PACKAGE_ANCHOR');
   const status=stateOf(x,current);
   if(status==='quarantined'||x.eligibility==='quarantined'){put(join(quarantine,fileName(x)),raw);q++;}
   else{exactPackage(raw,x,ledger,policy,currentHead,now);put(join(verified,fileName(x)),raw);v++;}
  }catch{f++;}
 }
 const duration=Math.ceil(performance.now()-start);
 const report=bytes({schema:'tkd365.g36.recovery-report.v1',run_id:runId,inventory_sha256:inventoryPin,backup_sha256:backupPin,ledger_head:currentHead,policy_sha256:currentPolicyPin,
  expected_count:i.expected_count,verified_count:v,quarantined_count:q,failed_count:f,duration_ms:duration,qualified:i.expected_count>0&&i.missing_eligible_hours===0&&Date.parse(i.until)-Date.parse(i.from)===86400000&&q===0&&f===0&&duration<=120000});
 put(join(out,'report.json'),report);syncDir(dirname(out));return {report,report_sha256:digest(report)};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{const [mode,...args]=process.argv.slice(2);
  if(mode==='backup'&&args.length===9){const [i,ip,p,pp,l,h,a,b,d]=args;console.log(JSON.stringify(backupSnapshot(read(i,256*K),ip,read(p,256*K),pp,read(l,80*M),h,a,b,d)));}
  else if(mode==='restore'&&args.length===9){const [b,bp,ip,p,pp,l,h,d,r]=args;const v=restoreSnapshot(b,bp,ip,read(p,256*K),pp,read(l,80*M),h,d,r);console.log(JSON.stringify({report_sha256:v.report_sha256,...JSON.parse(v.report)}));}
  else fail('USAGE');
 }catch{console.error('G36 recovery failed; preserve incomplete directory for investigation, never publish it as qualified.');process.exitCode=1;}
}
