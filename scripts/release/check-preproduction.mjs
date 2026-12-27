// Manual read-only CLI. Input manifests must be the independently retained
// originals, never the copies enclosed in the transferred release directories.
import { spawnSync } from 'node:child_process';
import { resolve,dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { verifyPreproduction } from './preproduction-readiness.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const git=(...args)=>{
  const r=spawnSync('git',args,{cwd:root,encoding:'utf8'});
  return r.status===0?r.stdout.trim():null;
};
try{
  const args=process.argv.slice(2);
  if(args.length!==6||git('rev-parse','--show-toplevel')!==root||git('status','--porcelain','--untracked-files=normal')!=='')
    throw Error('Invalid checkout or arguments');
  const [evidenceDir,candidateDir,candidateManifest,rollbackDir,rollbackManifest,qualityReport]=args.map(p=>resolve(p));
  const result=await verifyPreproduction({evidenceDir,candidateDir,candidateManifest,rollbackDir,rollbackManifest,qualityReport,revision:git('rev-parse','HEAD')});
  console.log(JSON.stringify(result,null,2));
  process.exitCode=result.verdict==='REVIEW_REQUIRED'?0:1;
}catch{
  console.error('NO_GO — checkout propre et arguments requis : dossier-de-recette candidat manifeste-candidat-original retour-arriere manifeste-retour-original rapport-complet. Aucune publication.');
  process.exitCode=1;
}
