// Explicit preflight; no deployment, no environment loading, no external I/O.
import { checkStagingFile } from './staging-preflight.mjs';
try{
  const [flag,file,target,productionSite,productionProject,...extra]=process.argv.slice(2);
  if(flag!=='--offline-staging-env'||!file||!target||!productionSite||!productionProject||extra.length)throw Error('Arguments refused');
  const report=await checkStagingFile(file,{target,productionSite,productionProject});
  console.log(JSON.stringify(report,null,2));
  if(report.status!=='configuration-check-passed')process.exitCode=1;
}catch{
  console.error('Configuration de recette refusée. Vérification locale uniquement, aucune publication.');
  process.exitCode=1;
}
