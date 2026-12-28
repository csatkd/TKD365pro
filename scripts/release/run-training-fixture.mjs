// Training CI exercise: real offline CLI roundtrip for both hosting paths, not a
// deployment, staging qualification, real account creation or import.
import { spawnSync } from 'node:child_process';
import { mkdtemp,readFile,rm,writeFile } from 'node:fs/promises';
import { resolve,dirname,join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { qualityPlan,FIXTURE_ORIGIN,FIXTURE_KEY } from '../quality/plan.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..'),out=join(root,'quality-results/full');
const read=name=>readFile(join(out,name),'utf8').then(JSON.parse);
const cli=(script,args,expected=0)=>{
  const result=spawnSync(process.execPath,[join(root,'scripts/release',script),...args],{cwd:root,encoding:'utf8',timeout:20000});
  if(result.status!==expected)throw Error('CLI failed');
  return JSON.parse(result.stdout);
};
let scratch;
try{
  if(process.env.SUPABASE_URL!==FIXTURE_ORIGIN||process.env.SUPABASE_ANON_KEY!==FIXTURE_KEY||process.env.VITE_SUPABASE_URL!==FIXTURE_ORIGIN||process.env.VITE_SUPABASE_ANON_KEY!==FIXTURE_KEY)throw Error('Fixture required');
  const [quality,pilot]=await Promise.all(['report.json','phase29-pilot-rehearsal.json'].map(read));
  const revision=quality.revision,plan=qualityPlan('full'),prerequisites=plan.slice(0,plan.findIndex(p=>p.id==='training-fixture'));
  if(!/^[a-f0-9]{40}$/.test(revision)||quality.mode!=='full'||quality.results.length!==prerequisites.length||!prerequisites.every(p=>quality.results.filter(r=>r.id===p.id&&r.status==='passed').length===1)||pilot.revision!==revision||pilot.scope!=='synthetic-ci-only'||pilot.gate?.status!=='no-go'||pilot.publication!=='blocked')throw Error('Prior fixture not confirmed');
  scratch=await mkdtemp(join(tmpdir(),'tkd365-training-ci-'));
  const kits=[];
  for(const [target,clubs,participants] of [['cpanel',2,50],['vps',3,100]]){
    const dir=join(scratch,target),args=[dir,revision,target,String(clubs),String(participants)];
    const created=cli('manage-training-kit.mjs',['--create-offline-training-kit',...args]);
    const verified=cli('manage-training-kit.mjs',['--verify-offline-training-kit',...args]);
    if(JSON.stringify(created)!==JSON.stringify(verified)||verified.publication!=='blocked'||verified.realDataPilot!=='blocked'||verified.status!=='training-kit-verified'||verified.exercises!==20||verified.participants!==participants||verified.clubs!==clubs)throw Error('Kit not confirmed');
    const support=cli('check-training-support.mjs',['--offline-training-support',join(dir,'support-log.example.json'),revision],1);
    const exercises=cli('check-training-support.mjs',['--offline-training-exercises',join(dir,'exercise-results.example.json'),revision],1);
    if(support.status!=='no-exercises-recorded'||support.publication!=='blocked'||exercises.status!=='exercise-checklist-incomplete'||exercises.publication!=='blocked')throw Error('Blank register accepted');
    kits.push({target,clubs,participants,files:verified.files,exercises:verified.exercises,blankSupport:support.status,blankExercises:exercises.status});
  }
  const report={revision,scope:'synthetic-ci-only',status:'training-materials-verified',kits,publication:'blocked',realDataPilot:'blocked'};
  await writeFile(join(out,'phase30-training-rehearsal.json'),JSON.stringify(report,null,2)+'\n',{mode:0o600});
  console.log('PHASE30_TRAINING_KITS_PASSED',JSON.stringify(report));
}catch{
  console.error('Phase 30 training fixture not confirmed; pilot remains blocked.');
  process.exitCode=1;
}finally{if(scratch)await rm(scratch,{recursive:true,force:true});}
