// Generate the actual blank institutional packet from the completed Phase 31
// rehearsal; check that no human pass/production approval can be inferred.
import assert from 'node:assert/strict';
import { readFile,writeFile,mkdtemp } from 'node:fs/promises';
import { dirname,resolve,join,basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FIXTURE_ORIGIN,FIXTURE_KEY } from '../quality/plan.mjs';
import { loadDemoEvidence,writeInstitutionalPacket,reviewInstitutionalRegister,institutionalChecks } from './institutional-rehearsal.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..'),out=join(root,'quality-results/full');
try{
 if(process.env.SUPABASE_URL!==FIXTURE_ORIGIN||process.env.SUPABASE_ANON_KEY!==FIXTURE_KEY||process.env.VITE_SUPABASE_URL!==FIXTURE_ORIGIN||process.env.VITE_SUPABASE_ANON_KEY!==FIXTURE_KEY)throw Error('Fixture required');
 const {revision}=JSON.parse(await readFile(join(out,'report.json'),'utf8'));
 const evidence=await loadDemoEvidence(out,revision,{interim:true});
 const parent=await mkdtemp(join(out,'phase32-institutional-'));
 const result=await writeInstitutionalPacket(join(parent,'kit'),evidence);
 const register=JSON.parse(await readFile(join(parent,'kit/registre.example.json'),'utf8'));
 const review=reviewInstitutionalRegister(register,{revision,evidenceId:evidence.evidenceId});
 assert.equal(review.status,'review-incomplete');
 assert.ok(review.checks.every(c=>c.status==='pending'));
 assert.equal(review.publication,'blocked');
 // Synthetic test values only, never persisted as human observations.
 const now=Date.now(),observedAt=new Date(now).toISOString();
 const complete=structuredClone(register);
 complete.results=institutionalChecks.map(c=>({check:c.id,status:'passed',observedAt,reviewerRole:c.role,incident:null}));
 const synthetic=reviewInstitutionalRegister(complete,{revision,evidenceId:evidence.evidenceId,now});
 assert.equal(synthetic.status,'ready-for-human-review');
 assert.equal(synthetic.realDataPilot,'blocked');assert.equal(synthetic.stagingApproval,'not-granted');
 const report={revision,scope:'synthetic-ci-only',status:'institutional-kit-verified',kitDirectory:basename(parent)+'/kit',evidenceId:evidence.evidenceId,checks:result.checks,captures:evidence.captures.length,files:result.files,blankRegister:review.status,syntheticReview:synthetic.status,humanObservations:0,publication:'blocked',realDataPilot:'blocked',stagingApproval:'not-granted'};
 await writeFile(join(out,'phase32-institutional-rehearsal.json'),JSON.stringify(report,null,2)+'\n',{mode:0o600});
 console.log('PHASE32_INSTITUTIONAL_KIT_PASSED',JSON.stringify(report));
}catch{
 console.error('Phase 32 institutional kit not confirmed; no human approval or publication.');
 process.exitCode=1;
}
