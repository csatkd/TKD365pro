// Manual offline preparation only; cannot publish. Run in the trusted checkout.
import { readFile, mkdir } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertPassedQuality, prepareHandoff, verifyHandoff } from './release-handoff.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const git=(...args)=>{
  const r=spawnSync('git',args,{cwd:root,encoding:'utf8'});
  if(r.status!==0) throw new Error('Trusted Git checkout required.');
  return r.stdout.trim();
};
try{
  if(git('rev-parse','--show-toplevel')!==root) throw new Error('Trusted Git checkout required.');
  const revision=git('rev-parse','HEAD');
  const args=process.argv.slice(2);
  if(args.length!==0 && !(args.length===2 && args[0]==='--verify')) throw new Error('Usage: node scripts/release/prepare-candidate.mjs [--verify DIRECTORY]');
  const parent=resolve(root,'quality-results/candidate');
  const trustedManifest=JSON.parse(await readFile(resolve(parent,'release-artifacts.json'),'utf8'));
  if(args.length){
    const result=await verifyHandoff({directory:resolve(args[1]),trustedManifest,revision,mode:'candidate'});
    console.log(JSON.stringify(result));
  }else{
    if(git('status','--porcelain','--untracked-files=normal')) throw new Error('Clean Git checkout required before staging.');
    assertPassedQuality(JSON.parse(await readFile(resolve(root,'quality-results/full/report.json'),'utf8')),revision);
    await mkdir(parent,{recursive:true,mode:0o700});
    const result=await prepareHandoff({
      webDir:resolve(root,'artifacts/tkd365pro/dist/public'),apiDir:resolve(root,'artifacts/api-server/dist'),
      outputParent:parent,trustedManifest,revision,mode:'candidate',env:process.env,
    });
    console.log(JSON.stringify(result));
  }
}catch{
  // Do not print configuration, file contents, environment variables or keys.
  console.error('Candidate preparation or verification refused. Check exact revision, clean checkout, full quality report, original audit and separate build/output directories. No publication performed.');
  process.exitCode=1;
}
