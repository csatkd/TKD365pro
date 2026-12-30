// G42: verify transported CI artifact bytes, replay G39/G40/G41; no release authority.
import {createHash} from 'node:crypto';
import {readFileSync,lstatSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {isDeepStrictEqual} from 'node:util';
import {inspectReception} from './g39-reception.mjs';
import {collectCounterReception,ciEvidenceNames} from './g40-counter-reception.mjs';
import {inspectGithubObservation,prepareInstruction} from './g41-instruction.mjs';

const digest=b=>createHash('sha256').update(b).digest('hex');
const require=(ok,code)=>{if(!ok)throw Error(code);};
const parse=b=>JSON.parse(b.toString('utf8'));
const receiptNames=['reception/g40-manifest.json','reception/g40-collected.json','reception/collected-report.json','reception/g41-collect.json'];
const helper=fileURLToPath(new URL('./g42-archive-zip.py',import.meta.url));

export function recheckArchives({revision,observationRaw,observationPin,zipDir,now=Date.now(),historical=false}){
 require(Buffer.isBuffer(observationRaw)&&observationRaw.length>0&&observationRaw.length<=65536&&digest(observationRaw)===observationPin,'OBSERVATION_PIN');
 const o=parse(observationRaw);
 const run={run_id:o.run?.id,attempt:o.run?.attempt,event:o.run?.event};
 // Historical replays are explicitly labelled and cannot be used as live PR observations.
 const checkedAt=historical?Date.parse(o.observed_at):now;
 const obs=inspectGithubObservation({revision,run,observationRaw,observationPin,now:checkedAt});
 require(obs.status==='complete-metadata-matched','OBSERVATION_INCOMPLETE');
 const dir=mkdtempSync(join(tmpdir(),'tkd365-g42-'));
 try{
  const child=spawnSync('python3',['-I',helper,resolve(zipDir),dir],{
   input:JSON.stringify({artifacts:obs.artifacts,files:[...ciEvidenceNames,...receiptNames]}),
   encoding:'utf8',timeout:60000,maxBuffer:65536,
  });
  require(child.status===0&&!child.error,'ZIP_INTEGRITY');
  const archives=JSON.parse(child.stdout);
  const read=n=>readFileSync(join(dir,n));
  const manifestRaw=read(receiptNames[0]),manifestPin=digest(manifestRaw),manifest=parse(manifestRaw);
  const c=collectCounterReception({revision,run,needs:manifest.needs,read,expectedManifest:manifest});
  require(c.report.manifestMatch&&c.report.passed===ciEvidenceNames.length&&c.report.technicalStatus==='same-run-automated-evidence-collected','RAW_PROOFS');
  // Compare the archived receipts with a fresh reconstruction, not only their claimed counts.
  const draft=collectCounterReception({revision,run,needs:manifest.needs,read}).report;
  require(isDeepStrictEqual(draft,parse(read(receiptNames[1]))),'G40_RECEIPT');
  require(isDeepStrictEqual(inspectReception({revision,read}).report,parse(read(receiptNames[2]))),'G39_RECEIPT');
  const g41draft=prepareInstruction({revision,read,manifestRaw,run,needs:manifest.needs,now:checkedAt});
  require(isDeepStrictEqual(g41draft,parse(read(receiptNames[3]))),'G41_RECEIPT');
  const instruction=prepareInstruction({revision,read,manifestRaw,manifestPin,run,observationRaw,observationPin,now:checkedAt});
  require(instruction.technical.passed===ciEvidenceNames.length&&instruction.observation.status==='complete-metadata-matched','REPLAY');
  return {schema:'tkd365.g42.archive-recheck.v1',revision,run,mode:historical?'historical-replay':'fresh-observation-replay',
   observed_at:obs.observed_at,observation_sha256:obs.observation_sha256,manifest_sha256:manifestPin,
   manifestPinSource:'archive-bound-to-api-observation-not-institutional-signature',
   archives,archiveIntegrity:{passed:archives.length,required:4},contentIntegrity:{passed:c.report.passed,required:ciEvidenceNames.length},
   reconstructedReceipts:3,integrationAtObservation:obs.integration,base_sha:obs.base_sha,
   externalAttestations:'not-provided',physicalWorm:'not-qualified',multisite:'not-qualified',
   decision:'NO-GO',publication:'blocked',institutionalDecision:'not-granted',productionAccess:0,
   publicPortal:'public-free-no-account-no-password'};
 }finally{rmSync(dir,{recursive:true,force:true});}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 try{
  const [revision,observationPath,observationPin,zipDir,...opts]=process.argv.slice(2);
  require(opts.length===0||opts.length===1&&opts[0]==='--historical','USAGE');
  const s=lstatSync(observationPath);
  require(s.isFile()&&!s.isSymbolicLink()&&s.size>0&&s.size<=65536,'OBSERVATION_FILE');
  const observationRaw=readFileSync(observationPath);
  console.log(JSON.stringify(recheckArchives({revision,observationRaw,observationPin,zipDir,historical:opts.length===1}),null,2));
 }catch{console.error('G42 : rejeu refusé ; aucune autorisation.');process.exitCode=1;}
}
