import { mkdtemp,rm,readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { assertPassedQuality,prepareHandoff } from '../release/release-handoff.mjs';
import { qualityEnvironment } from '../quality/plan.mjs';
import { startDemoServer } from './demo-sandbox.mjs';

export async function stageLocalDemo(root,revision,{requireFullQuality=true}={}){
  const resultDir=join(root,'quality-results/full');
  const [quality,manifest]=await Promise.all(['report.json','release-artifacts.json'].map(file=>readFile(join(resultDir,file),'utf8').then(JSON.parse)));
  if(requireFullQuality)assertPassedQuality(quality,revision);
  if(manifest?.revision!==revision||manifest.mode!=='fixture'||manifest.status!=='passed'||manifest.publication!=='blocked')throw Error('A passed fixture audit at exact revision is required');
  // Always use synthetic build environment, never the caller's credentials.
  const env=qualityEnvironment({},true);
  const scratch=await mkdtemp(join(tmpdir(),'tkd365-local-demo-'));
  let server,closed=false;
  const close=async()=>{if(closed)return;closed=true;try{await server?.close();}finally{await rm(scratch,{recursive:true,force:true});}};
  try{
    const staged=await prepareHandoff({webDir:join(root,'artifacts/tkd365pro/dist/public'),apiDir:join(root,'artifacts/api-server/dist'),outputParent:scratch,trustedManifest:manifest,revision,mode:'fixture',env});
    server=await startDemoServer({directory:staged.directory,manifest,revision});
    return {origin:server.origin,webFiles:staged.webFiles,scope:'loopback-fixture-read-only',publication:'blocked',close};
  }catch(error){await close();throw error;}
}
