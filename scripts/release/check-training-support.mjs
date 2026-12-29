import { readTrainingSupport, readTrainingExercises } from './training-support.mjs';
try{
  const [flag,file,revision,...extra]=process.argv.slice(2);
  if(!['--offline-training-support','--offline-training-exercises'].includes(flag)||!file||!/^[a-f0-9]{40}$/.test(revision??'')||extra.length)throw Error('Arguments refused');
  const result=await (flag==='--offline-training-support'?readTrainingSupport:readTrainingExercises)(file,{revision});
  console.log(JSON.stringify(result,null,2));
  if(!['exercise-reviewable','exercise-checklist-reviewable'].includes(result.status))process.exitCode=1;
}catch{
  console.error('Registre de formation refusé ; aucune transmission ni publication.');
  process.exitCode=1;
}
