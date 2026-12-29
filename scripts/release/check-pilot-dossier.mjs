// Explicit local review only. Expected revision is supplied independently by
// the responsible operator; this command cannot approve or publish anything.
import { checkPilotDirectory } from './pilot-qualification.mjs';
try{
  const [flag,directory,revision,...extra]=process.argv.slice(2);
  if(flag!=='--offline-pilot-dossier'||!directory||!revision||extra.length||!/^[a-f0-9]{40}$/.test(revision))throw Error('Arguments refused');
  const result=await checkPilotDirectory(directory,{revision});
  console.log(JSON.stringify(result,null,2));
  if(result.status!=='eligible-for-human-pilot-review')process.exitCode=1;
}catch{
  console.error('Dossier de recette refusé. Contrôle local uniquement ; aucune publication et aucun accès à un service.');
  process.exitCode=1;
}
