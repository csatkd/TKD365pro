// Pilot qualification CI check: consume only prior loopback fixture evidence and prove
// that the pilot gate still says NO-GO. Not a staging qualification.
import { readFile, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { qualityPlan, FIXTURE_ORIGIN, FIXTURE_KEY } from '../quality/plan.mjs';
import { evaluatePilotDossier } from './pilot-qualification.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..'),out=resolve(root,'quality-results/full');
const read=async name=>JSON.parse(await readFile(resolve(out,name),'utf8'));
try{
  if(process.env.SUPABASE_URL!==FIXTURE_ORIGIN||process.env.SUPABASE_ANON_KEY!==FIXTURE_KEY||process.env.VITE_SUPABASE_URL!==FIXTURE_ORIGIN||process.env.VITE_SUPABASE_ANON_KEY!==FIXTURE_KEY)throw Error('Fixture required');
  const [quality,manifest,handoff,load,staticReport]=await Promise.all(['report.json','release-artifacts.json','handoff-rehearsal.json','phase27-load.json','static-rehearsal.json'].map(read));
  const plan=qualityPlan('full');
  const prerequisites=plan.slice(0,plan.findIndex(p=>p.id==='pilot-fixture'));
  const revision=quality.revision;
  if(!/^[a-f0-9]{40}$/.test(revision)||quality.mode!=='full'||quality.results.length!==prerequisites.length||!prerequisites.every(p=>quality.results.filter(r=>r.id===p.id&&r.status==='passed').length===1))throw Error('Prior checks not confirmed');
  if(manifest.mode!=='fixture'||manifest.status!=='passed'||manifest.revision!==revision||manifest.publication!=='blocked'||handoff.revision!==revision||handoff.mode!=='fixture'||handoff.status!=='verified'||handoff.fixtureOnly!==true||handoff.publication!=='blocked'||handoff.checks?.gracefulShutdown!==true||handoff.checks?.logPrivacyFixture!==true)throw Error('Fixture provenance not confirmed');
  if(load.publication!=='blocked'||load.scope!=='local HTTP; synthetic SDK, database and score RPC'||!Array.isArray(load.reports)||load.reports.length!==3||!load.reports.every((r,i)=>r.accounts===[25,50,100][i]&&r.requests===r.accounts&&r.unexpected===0)||staticReport.errors!==0||staticReport.deniedPathsCorrect!==true)throw Error('Synthetic rehearsal incomplete');
  const gate=evaluatePilotDossier({scope:'fixture',revision},{revision,qualityVerified:false,handoffVerified:false});
  if(gate.status!=='no-go'||gate.publication!=='blocked'||gate.realDataPilot!=='blocked'||gate.checks.some(c=>c.passed))throw Error('Pilot gate accepted fixture');
  const report={revision,scope:'synthetic-ci-only',prerequisitesPassed:prerequisites.length,syntheticLoadStages:[25,50,100],gate,publication:'blocked'};
  await writeFile(resolve(out,'phase29-pilot-rehearsal.json'),JSON.stringify(report,null,2)+'\n',{mode:0o600});
  console.log('PHASE29_FIXTURE_NO_GO_CONFIRMED',JSON.stringify({prerequisitesPassed:prerequisites.length,mandatoryStagingChecks:gate.checks.length,publication:'blocked'}));
}catch{
  console.error('Phase 29 fixture evidence not confirmed; pilot remains blocked.');
  process.exitCode=1;
}
