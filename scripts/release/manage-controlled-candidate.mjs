// Offline candidate build/verify. No service, auth, migration, or deployment.
import '../quality/guard-local-network.mjs';
import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { dirname,resolve,join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadStagingLayout,outsideCheckout } from './staging-isolation.mjs';
import { createControlledCandidate,verifyControlledCandidate } from './controlled-candidate.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
try{
 const [flag,first,second,revision,target,...extra]=process.argv.slice(2);
 if(!['--prepare-staging-candidate','--verify-staging-candidate'].includes(flag)||!first||!second||!/^[a-f0-9]{40}$/.test(revision??'')||!['cpanel','vps'].includes(target)||extra.length)throw Error('Arguments refused');
 const git=(...args)=>{const r=spawnSync('git',args,{cwd:root,encoding:'utf8',timeout:10000});if(r.status!==0)throw Error('Trusted checkout required');return r.stdout.trim();};
 if(git('rev-parse','--show-toplevel')!==root||git('rev-parse','HEAD')!==revision||git('status','--porcelain','--untracked-files=normal'))throw Error('Exact clean revision required');
 let result;
 if(flag==='--prepare-staging-candidate'){
  const layout=await loadStagingLayout(await outsideCheckout(root,first,{existing:true}),{revision,target});
  const output=await outsideCheckout(root,second);
  const evidence=join(root,'quality-results/full');
  const [qualityBytes,stagingBytes]=await Promise.all(['report.json','phase33-staging-layout.json'].map(f=>readFile(join(evidence,f))));
  result=await createControlledCandidate({root,output,layout,revision,target,qualityBytes,stagingBytes});
 }else{
  const handoff=await outsideCheckout(root,first,{existing:true});
  const originalEvidence=await outsideCheckout(root,second,{existing:true});
  result=await verifyControlledCandidate({handoff,originalEvidence,revision,target});
 }
 console.log(JSON.stringify(result,null,2));
}catch{
 console.error('Candidat refusé : vérifier la révision, le dossier privé, les preuves et le build. Aucun service ni migration lancé.');
 process.exitCode=1;
}
