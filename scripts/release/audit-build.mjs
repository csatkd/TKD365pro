import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { auditArtifacts,matchArtifactManifest } from './artifact-audit.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const mode=process.argv[2]??'fixture';
const verify=process.argv[3]==='--verify';
if(!['fixture','candidate'].includes(mode)||(!verify&&process.argv.length>3)||process.argv.length>4){console.error('Usage: node scripts/release/audit-build.mjs fixture|candidate [--verify]');process.exit(2);}
const reportPath=resolve(root,'quality-results',mode==='fixture'?'full':'candidate','release-artifacts.json');
const git=spawnSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'});
const gitRoot=spawnSync('git',['rev-parse','--show-toplevel'],{cwd:root,encoding:'utf8'});
const result=await auditArtifacts({webDir:resolve(root,'artifacts/tkd365pro/dist/public'),apiDir:resolve(root,'artifacts/api-server/dist'),mode,env:process.env,revision:gitRoot.stdout?.trim()===root?git.stdout?.trim():null});
let ok=result.status==='passed';
if(verify){
  try{ok=matchArtifactManifest(JSON.parse(await readFile(reportPath,'utf8')),result);}catch{ok=false;}
  console.log('Manifest comparison: '+(ok?'matched':'FAILED'));
}else{
  await mkdir(dirname(reportPath),{recursive:true});
  await writeFile(reportPath,JSON.stringify(result,null,2)+'\n',{mode:0o600});
}
console.log(JSON.stringify({mode,status:result.status,findings:result.findings,metrics:result.metrics,webFiles:result.web.number,apiFiles:result.api.number,publication:result.publication}));
process.exitCode=ok?0:1;
