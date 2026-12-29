// Local manual generator/verifier. A trusted, clean checkout at the expected
// revision is required. The kit intentionally contains no compiled application.
import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createTrainingKit, verifyTrainingKit } from './pilot-training-kit.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
try{
  const [flag,directory,revision,target,clubs,participants,...extra]=process.argv.slice(2);
  if(!['--create-offline-training-kit','--verify-offline-training-kit'].includes(flag)||!directory||!/^[a-f0-9]{40}$/.test(revision??'')||!['cpanel','vps'].includes(target)||!/^\d{1,3}$/.test(clubs??'')||!/^\d{1,3}$/.test(participants??'')||extra.length)throw Error('Arguments refused');
  const git=(...args)=>{const r=spawnSync('git',args,{cwd:root,encoding:'utf8',timeout:10000});if(r.status!==0)throw Error('Trusted checkout required');return r.stdout.trim();};
  if(git('rev-parse','--show-toplevel')!==root||git('rev-parse','HEAD')!==revision||git('status','--porcelain','--untracked-files=normal'))throw Error('Clean exact revision required');
  const options={revision,target,clubs:Number(clubs),participants:Number(participants)};
  const result=await (flag==='--create-offline-training-kit'?createTrainingKit:verifyTrainingKit)(root,directory,options);
  console.log(JSON.stringify(result,null,2));
}catch{
  console.error('Kit de formation refusé : révision exacte, dossier privé et paramètres bornés requis. Aucun déploiement ni accès distant.');
  process.exitCode=1;
}
