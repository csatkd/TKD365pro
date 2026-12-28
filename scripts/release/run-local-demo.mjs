// Interactive demonstration on workstation: no remote host, credentials or write.
import '../quality/guard-local-network.mjs';
import { spawnSync } from 'node:child_process';
import { dirname,resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { demoScenes } from '../demo/demo-sandbox.mjs';
import { stageLocalDemo } from '../demo/demo-release.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
let staged,browser,session,timer;
try{
  const [flag,revision,sceneId,...extra]=process.argv.slice(2),scene=demoScenes.find(s=>s.id===sceneId);
  if(flag!=='--launch-local-demo'||!/^[a-f0-9]{40}$/.test(revision??'')||!scene||extra.length)throw Error('Arguments refused');
  const git=(...args)=>{const r=spawnSync('git',args,{cwd:root,encoding:'utf8',timeout:10000});if(r.status!==0)throw Error('Trusted checkout required');return r.stdout.trim();};
  if(git('rev-parse','--show-toplevel')!==root||git('rev-parse','HEAD')!==revision||git('status','--porcelain','--untracked-files=normal'))throw Error('Exact clean revision required');
  staged=await stageLocalDemo(root,revision);
  const {openDemoBrowser,openDemoScene}=await import('../demo/demo-browser.mjs');
  browser=await openDemoBrowser(false);
  session=await openDemoScene(browser,staged.origin,scene);
  console.log(JSON.stringify({scene:scene.id,scope:'loopback-fixture-read-only',publication:'blocked',durationLimitMinutes:15},null,2));
  let stop;
  const signal=new Promise(r=>{stop=r;});
  process.once('SIGINT',stop);process.once('SIGTERM',stop);
  await Promise.race([session.page.waitForEvent('close',{timeout:0}),signal,new Promise(r=>{timer=setTimeout(r,15*60*1000);})]);
  process.removeListener('SIGINT',stop);process.removeListener('SIGTERM',stop);
}catch{
  console.error('Démonstration non confirmée : checkout, CI full, build fixture et navigateur local requis. Aucune publication.');
  process.exitCode=1;
}finally{
  clearTimeout(timer);
  try{await session?.close();}finally{try{await browser?.close();}finally{await staged?.close();}}
}
