// Rebuild the actual web/API with fictitious candidate-shaped configuration.
// Do not start either build, and never export synthetic deployable bytes.
import assert from 'node:assert/strict';
import { readFile,writeFile,mkdtemp,rm,appendFile } from 'node:fs/promises';
import { dirname,resolve,join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { FIXTURE_ORIGIN,FIXTURE_KEY } from '../quality/plan.mjs';
import { syntheticLayout } from './staging-layout-fixtures.mjs';
import { createControlledCandidate,verifyControlledCandidate } from './controlled-candidate.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..'),out=join(root,'quality-results/full');
let scratch,stage='prerequisites';
try{
 if(process.env.SUPABASE_URL!==FIXTURE_ORIGIN||process.env.SUPABASE_ANON_KEY!==FIXTURE_KEY||process.env.VITE_SUPABASE_URL!==FIXTURE_ORIGIN||process.env.VITE_SUPABASE_ANON_KEY!==FIXTURE_KEY)throw Error('Fixture required');
 const [qualityBytes,stagingBytes]=await Promise.all(['report.json','phase33-staging-layout.json'].map(f=>readFile(join(out,f))));
 const revision=JSON.parse(qualityBytes.toString('utf8')).revision,target='vps';
 const layout=syntheticLayout(revision,target);
 scratch=await mkdtemp(join(tmpdir(),'tkd365-phase34-'));
 stage='candidate-build-audit-copy';
 const candidate=await createControlledCandidate({root,output:join(scratch,'packet'),layout,revision,target,qualityBytes,stagingBytes,fixture:true,interim:true});
 const verification={handoff:candidate.handoff,originalEvidence:candidate.originalEvidence,revision,target,fixture:true,interim:true};
 stage='independent-byte-verification';
 assert.equal((await verifyControlledCandidate(verification)).status,'candidate-bytes-verified');
 stage='tamper-test';
 await appendFile(join(candidate.handoff,'web/index.html'),'\n<!-- synthetic alteration -->\n');
 await assert.rejects(verifyControlledCandidate(verification));
 stage='inventory-report';
 // Export SQL inventory only: no statements, secrets, candidate binary or
 // candidate-shaped original manifest escapes the temporary directory.
 const inventory=await readFile(join(candidate.originalEvidence,'sql-inventory.json'));
 await writeFile(join(out,'phase34-sql-inventory.json'),inventory,{mode:0o600});
 const report={schema:1,revision,scope:'synthetic-candidate-never-publish',status:'candidate-rehearsal-verified',target,webFiles:candidate.webFiles,apiFiles:candidate.apiFiles,initialGzipBytes:candidate.initialGzipBytes,sqlFiles:candidate.sqlFiles,sqlSummary:candidate.sqlSummary,sqlInventory:'phase34-sql-inventory.json',liveConnections:0,sqlExecuted:0,tamperingRejected:true,syntheticCandidateExported:false,publication:'blocked',realDataPilot:'blocked',stagingApproval:'not-granted',migrationApproval:'not-granted'};
 await writeFile(join(out,'phase34-candidate-rehearsal.json'),JSON.stringify(report,null,2)+'\n',{mode:0o600});
 console.log('PHASE34_CANDIDATE_REHEARSAL_PASSED',JSON.stringify(report));
}catch(error){
 // Only fixed stage and generic category, no compiler stdout, env or paths.
 console.error('Phase 34 candidate not confirmed; publication blocked.',stage,error?.message==='web compilation failed'?'web build failed':error?.message==='api compilation failed'?'api build failed':error?.message==='Candidate audit failed'?'audit failed':'rehearsal failed');
 process.exitCode=1;
}finally{if(scratch)await rm(scratch,{recursive:true,force:true});}
