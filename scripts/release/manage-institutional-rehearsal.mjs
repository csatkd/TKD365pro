// Local launch only. No connection, no authentication, no deploy.
import '../quality/guard-local-network.mjs';
import { spawnSync } from 'node:child_process';
import { dirname,resolve,join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDemoEvidence,writeInstitutionalPacket,outsideCheckout,boundedRead,reviewInstitutionalRegister } from './institutional-rehearsal.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
try{
 const [flag,path,revision,...extra]=process.argv.slice(2);
 if(!['--create-local-acceptance-kit','--review-local-acceptance'].includes(flag)||!path||!/^[a-f0-9]{40}$/.test(revision??'')||extra.length)throw Error('Arguments refused');
 const git=(...args)=>{const r=spawnSync('git',args,{cwd:root,encoding:'utf8',timeout:10000});if(r.status!==0)throw Error('Trusted checkout required');return r.stdout.trim();};
 if(git('rev-parse','--show-toplevel')!==root||git('rev-parse','HEAD')!==revision||git('status','--porcelain','--untracked-files=normal'))throw Error('Exact clean revision required');
 const evidence=await loadDemoEvidence(join(root,'quality-results/full'),revision);
 const location=await outsideCheckout(root,path);
 const result=flag==='--create-local-acceptance-kit'?await writeInstitutionalPacket(location,evidence):reviewInstitutionalRegister(JSON.parse((await boundedRead(location)).toString('utf8')),{revision,evidenceId:evidence.evidenceId});
 console.log(JSON.stringify(result,null,2));
 if(!['packet-prepared','ready-for-human-review'].includes(result.status))process.exitCode=1;
}catch{
 console.error('Dossier de recette institutionnelle refusé ; aucune publication ni préproduction autorisée.');
 process.exitCode=1;
}
