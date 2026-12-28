// Explicit manual offline check; not a backup or production Storage client.
import { readFile, lstat } from 'node:fs/promises';
import { verifyPrivateObjectRestore } from './private-object-restore.mjs';
try{
  const [flag,manifestPath,restoreDir,...extra]=process.argv.slice(2);
  if(flag!=='--local-staging-export'||!manifestPath||!restoreDir||extra.length)throw Error('Arguments invalid');
  const stat=await lstat(manifestPath);
  if(!stat.isFile()||stat.isSymbolicLink()||stat.size>12*1024*1024)throw Error('Manifest invalid');
  const manifest=JSON.parse(await readFile(manifestPath,'utf8'));
  if(manifest.scope!=='staging')throw Error('Staging manifest required');
  console.log(JSON.stringify(await verifyPrivateObjectRestore(restoreDir,manifest)));
}catch{
  console.error('Vérification refusée : manifeste indépendant et export de recette privé requis. Aucun transfert ni publication.');
  process.exitCode=1;
}
