// Candidate preparation is offline, compile-only, not a migration or deployment.
import { spawnSync } from 'node:child_process';
import { mkdtemp,mkdir,rm,writeFile,readFile,lstat,readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join,basename,resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { qualityEnvironment,qualityPlan,qualityVerdict } from '../quality/plan.mjs';
import { evaluateStagingLayout,buildOverridesAbsent,webKeys } from './staging-isolation.mjs';
import { auditArtifacts } from './artifact-audit.mjs';
import { prepareHandoff,verifyHandoff } from './release-handoff.mjs';
import { inventorySqlSources,sha256 } from './candidate-sql-inventory.mjs';
const hex=(v,n)=>typeof v==='string'&&v.length===n&&/^[a-f0-9]+$/.test(v);
const json=v=>JSON.stringify(v,null,2)+'\n';
const parse=b=>JSON.parse(b.toString('utf8'));
const guard=fileURLToPath(new URL('../quality/guard-local-network.mjs',import.meta.url));
const blocked={publication:'blocked',realDataPilot:'blocked',stagingApproval:'not-granted',migrationApproval:'not-granted'};
const allowedTargets=['cpanel','vps'];
export function assertStagingPrerequisites(quality,staging,revision,{interim=false}={}){
 const plan=qualityPlan('full'),prior=plan.slice(0,plan.findIndex(s=>s.id==='candidate-fixture'));
 if(!hex(revision,40)||quality?.revision!==revision||quality.mode!=='full'||!Array.isArray(quality.results))throw Error('Quality evidence refused');
 if(interim?(quality.results.length!==prior.length||!prior.every(p=>quality.results.filter(r=>r.id===p.id&&r.status==='passed').length===1)):(quality.verdict!=='automated-passed'||qualityVerdict('full',plan,quality.results)!=='automated-passed'))throw Error('Quality incomplete');
 if(staging?.revision!==revision||staging.scope!=='synthetic-ci-only'||staging.status!=='staging-kits-verified'||staging.publication!=='blocked'||staging.realDataPilot!=='blocked'||staging.stagingApproval!=='not-granted'||staging.liveConnections!==0||staging.humanApprovals!==0||!Array.isArray(staging.results)||staging.results.length!==2||!allowedTargets.every(t=>staging.results.filter(r=>r.target===t&&r.blankLayout==='blocked'&&r.syntheticLayout==='configuration-reviewable'&&r.productionRestoreMixup==='blocked').length===1))throw Error('Staging fixture refused');
}
export function projectBuildEnvironment(layout,parent,{revision,target,fixture=false}={}){
 const review=evaluateStagingLayout(layout.topology,layout.web,layout.api,{revision,target,fixture});
 if(review.status!=='configuration-reviewable')throw Error('Layout refused');
 // Host identity and server secrets NEVER enter the child process environment.
 const safe=qualityEnvironment(parent,false);
 const web={...safe,...Object.fromEntries(webKeys.map(k=>[k,layout.web[k]]))};
 const api={...safe,NODE_ENV:'production'};
 const audit={...Object.fromEntries(webKeys.map(k=>[k,layout.web[k]])),SUPABASE_URL:layout.web.VITE_SUPABASE_URL,SUPABASE_ANON_KEY:layout.web.VITE_SUPABASE_ANON_KEY,TKD365_EXPECTED_SUPABASE_ORIGIN:layout.web.VITE_SUPABASE_URL};
 return {web,api,audit};
}
const privateKeys=['SUPABASE_SERVICE_ROLE_KEY','TKD365_OPS_TOKEN','PSS_WEBHOOK_API_KEY','CRON_SECRET','TKD365_CRON_USER_ID','SESSION_SECRET'];
export function candidateIsolationFindings(bytes,layout){
 const findings=[];
 if(privateKeys.some(k=>typeof layout.api[k]==='string'&&layout.api[k].length>=20&&bytes.includes(Buffer.from(layout.api[k]))))findings.push('DECLARED_PRIVATE_CREDENTIAL_FOUND');
 const otherRefs=[layout.topology.production.projectRef,layout.topology.restore.projectRef,layout.topology.development.projectRef].filter(v=>typeof v==='string'&&v.length===20);
 if(otherRefs.some(ref=>bytes.includes(Buffer.from(ref+'.supabase.co'))))findings.push('OTHER_PROJECT_HOST_FOUND');
 return findings;
}
async function scanCandidate(manifest,builds,layout){
 const failures=new Set();
 for(const kind of ['web','api'])for(const f of manifest[kind].files){
  if(f.bytes>64*1024*1024)throw Error('Candidate file capacity refused');
  const file=join(builds[kind],f.path),s=await lstat(file);
  if(!s.isFile()||s.isSymbolicLink()||s.size!==f.bytes)throw Error('Candidate bytes changed');
  const bytes=await readFile(file);
  if(sha256(bytes)!==f.sha256)throw Error('Candidate bytes changed');
  for(const finding of candidateIsolationFindings(bytes,layout))failures.add(finding);
 }
 return [...failures].sort();
}
function compile(root,builds,environment){
 const webRoot=join(root,'artifacts/tkd365pro'),apiRoot=join(root,'artifacts/api-server');
 const run=(cwd,args,env,stage)=>{
  const result=spawnSync(process.execPath,['--import',guard,...args],{cwd,env,encoding:'utf8',timeout:240000,maxBuffer:8*1024*1024,stdio:['ignore','pipe','pipe']});
  // Compiler output may contain inputs or paths; do not propagate it.
  if(result.status!==0||result.error)throw Error(stage+' compilation failed');
 };
 run(webRoot,['--max-old-space-size=3072',join(webRoot,'node_modules/vite/bin/vite.js'),'build','--config',join(webRoot,'vite.config.ts'),'--outDir',builds.web],environment.web,'web');
 run(apiRoot,[join(apiRoot,'build.mjs'),'--output-dir',builds.api],environment.api,'api');
}
const evidenceNames=['candidate-record.json','quality-report.json','staging-report.json','release-artifacts.json','sql-inventory.json'];
const qualityMatch=(quality,revision,interim)=>assertStagingPrerequisites(quality[0],quality[1],revision,{interim});
const recordKeys=['schema','revision','target','scope','status','handoffName','digests','publicBuildBinding','publication','realDataPilot','stagingApproval','migrationApproval'];
const exact=(obj,keys)=>!!obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).length===keys.length&&keys.every(k=>Object.hasOwn(obj,k));
async function readOrdinary(file,limit){
 const s=await lstat(file);if(!s.isFile()||s.isSymbolicLink()||s.size<1||s.size>limit)throw Error('Evidence refused');
 const b=await readFile(file);if(b.length!==s.size)throw Error('Evidence changed');return b;
}
async function dir(path){const s=await lstat(path);if(!s.isDirectory()||s.isSymbolicLink())throw Error('Directory refused');}
const binding=layout=>sha256(Buffer.from(json(Object.fromEntries(webKeys.map(k=>[k,layout.web[k]])))));
/** Compare independent original evidence with candidate bytes. This is not
 * signature verification; the operator must retain the original separately. */
export async function verifyControlledCandidate({handoff,originalEvidence,revision,target,fixture=false,interim=false}){
 await dir(originalEvidence);
 if((await readdir(originalEvidence)).sort().join('|')!==[...evidenceNames].sort().join('|'))throw Error('Unexpected evidence inventory');
 const record=parse(await readOrdinary(join(originalEvidence,'candidate-record.json'),65536));
 if(!exact(record,recordKeys)||record.schema!==1||record.revision!==revision||record.target!==target||!allowedTargets.includes(target)||record.scope!==(fixture?'synthetic-candidate-never-publish':'offline-staging-candidate')||record.status!=='candidate-prepared'||!exact(record.digests,['quality','staging','manifest','sql'])||!hex(record.publicBuildBinding,64)||Object.entries(blocked).some(([k,v])=>record[k]!==v)||record.handoffName!==basename(handoff))throw Error('Candidate record refused');
 const [quality,staging,manifest,sql]=await Promise.all([
  readOrdinary(join(originalEvidence,'quality-report.json'),262144),readOrdinary(join(originalEvidence,'staging-report.json'),262144),
  readOrdinary(join(originalEvidence,'release-artifacts.json'),4*1024*1024),readOrdinary(join(originalEvidence,'sql-inventory.json'),2*1024*1024),
 ]);
 for(const [k,b] of [['quality',quality],['staging',staging],['manifest',manifest],['sql',sql]])if(sha256(b)!==record.digests[k])throw Error('Independent evidence digest mismatch');
 qualityMatch([parse(quality),parse(staging)],revision,interim);
 const s=parse(sql);if(s.revision!==revision||s.scope!=='committed-sql-inventory-only'||s.status!=='inventory-complete'||s.migrationApproval!=='not-granted'||s.applicationOrder!=='not-determined')throw Error('SQL inventory refused');
 const verified=await verifyHandoff({directory:handoff,trustedManifest:parse(manifest),revision,mode:'candidate'});
 return {schema:1,revision,target,scope:record.scope,status:'candidate-bytes-verified',...blocked,webFiles:verified.webFiles,apiFiles:verified.apiFiles,sqlFiles:s.files.length};
}
/** The actual Vite/esbuild builds are recompiled in a fresh temp directory.
 * The fixture and operator paths share this code; fixture is never published. */
export async function createControlledCandidate({root,output,layout,revision,target,qualityBytes,stagingBytes,fixture=false,interim=false,parent=process.env}){
 if(!allowedTargets.includes(target)||!hex(revision,40))throw Error('Invalid options');
 qualityMatch([parse(qualityBytes),parse(stagingBytes)],revision,interim);
 const environment=projectBuildEnvironment(layout,parent,{revision,target,fixture});
 if(!await buildOverridesAbsent(root))throw Error('Local dotenv overrides refused');
 const sql=await inventorySqlSources(root,revision),sqlBytes=Buffer.from(json(sql));
 const scratch=await mkdtemp(join(tmpdir(),'tkd365-candidate-build-'));
 let made=false;
 try{
  await mkdir(output,{mode:0o700});made=true;
  const builds={web:join(scratch,'web'),api:join(scratch,'api')};
  compile(root,builds,environment);
  const manifest=await auditArtifacts({webDir:builds.web,apiDir:builds.api,mode:'candidate',env:environment.audit,revision});
  if(manifest.status!=='passed')throw Error('Candidate audit failed');
  const findings=await scanCandidate(manifest,builds,layout);
  if(findings.length)throw Error('Candidate isolation refused');
  const handoff=await prepareHandoff({webDir:builds.web,apiDir:builds.api,outputParent:output,trustedManifest:manifest,revision,mode:'candidate',env:environment.audit});
  const originalEvidence=join(output,'original-evidence');await mkdir(originalEvidence,{mode:0o700});
  const manifestBytes=Buffer.from(json(manifest));
  const record={schema:1,revision,target,scope:fixture?'synthetic-candidate-never-publish':'offline-staging-candidate',status:'candidate-prepared',handoffName:basename(handoff.directory),digests:{quality:sha256(qualityBytes),staging:sha256(stagingBytes),manifest:sha256(manifestBytes),sql:sha256(sqlBytes)},publicBuildBinding:binding(layout),...blocked};
  for(const [name,bytes] of [['candidate-record.json',Buffer.from(json(record))],['quality-report.json',qualityBytes],['staging-report.json',stagingBytes],['release-artifacts.json',manifestBytes],['sql-inventory.json',sqlBytes]])await writeFile(join(originalEvidence,name),bytes,{mode:0o600,flag:'wx'});
  const verified=await verifyControlledCandidate({handoff:handoff.directory,originalEvidence,revision,target,fixture,interim});
  return {...verified,status:'candidate-prepared',handoff:handoff.directory,originalEvidence,sqlSummary:sql.summary,initialGzipBytes:manifest.metrics.initialGzipBytes};
 }catch(error){if(made)await rm(output,{recursive:true,force:true});throw error;}
 finally{await rm(scratch,{recursive:true,force:true});}
}
