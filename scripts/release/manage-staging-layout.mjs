// Explicit local preparation and syntax review only. No staging or live IO.
import '../quality/guard-local-network.mjs';
import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { dirname,resolve,join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStagingKit,reviewStagingDirectory,outsideCheckout,assertInstitutionalPrerequisites,buildOverridesAbsent } from './staging-isolation.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
try{
 const [flag,path,revision,target,...extra]=process.argv.slice(2);
 if(!['--create-staging-layout-kit','--review-staging-layout'].includes(flag)||!path||!/^[a-f0-9]{40}$/.test(revision??'')||!['cpanel','vps'].includes(target)||extra.length)throw Error('Arguments refused');
 const git=(...args)=>{const r=spawnSync('git',args,{cwd:root,encoding:'utf8',timeout:10000});if(r.status!==0)throw Error('Trusted checkout required');return r.stdout.trim();};
 if(git('rev-parse','--show-toplevel')!==root||git('rev-parse','HEAD')!==revision||git('status','--porcelain','--untracked-files=normal'))throw Error('Exact clean revision required');
 const out=join(root,'quality-results/full');
 const read=async file=>JSON.parse(await readFile(join(out,file),'utf8'));
 assertInstitutionalPrerequisites(await read('report.json'),await read('phase32-institutional-rehearsal.json'),revision);
 const location=await outsideCheckout(root,path,{existing:flag==='--review-staging-layout'});
 let result;
 if(flag==='--create-staging-layout-kit')result=await createStagingKit(location,{revision,target});
 else{
  result=await reviewStagingDirectory(location,{revision,target});
  const absent=await buildOverridesAbsent(root);
  result.checks.push({id:'no-ambient-vite-dotenv',passed:absent});
  if(!absent)result.status='blocked';
 }
 console.log(JSON.stringify(result,null,2));
 if(!['kit-prepared','configuration-reviewable'].includes(result.status))process.exitCode=1;
}catch{
 console.error('Préparation de recette refusée : checkout, preuves, chemin privé ou configuration à vérifier. Aucune connexion ni publication.');
 process.exitCode=1;
}
