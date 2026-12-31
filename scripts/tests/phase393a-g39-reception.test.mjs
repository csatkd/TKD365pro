import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {inspectReception,evidenceNames,receiptMarkdown} from '../release/g39-reception.mjs';
import {qualityPlan} from '../quality/plan.mjs';
import {PublicVerificationGateway,parseGatewayConfig} from '../../artifacts/api-server/src/lib/publicVerificationGateway.ts';

const revision='a'.repeat(40),encode=o=>Buffer.from(JSON.stringify(o)),digest=b=>createHash('sha256').update(b).digest('hex');
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
const runner=read('scripts/schema/run-business-rehearsal.mjs');
// Fixture schema follows the real runner's declared save() evidence: no actual
// SQL or CI success is asserted by these tests.
function syntheticEvidence(){
 const entries=new Map();
 for(const mode of ['quick','full']) entries.set(mode+'/report.json',encode({revision,mode,verdict:mode==='quick'?'targeted-passed':'automated-passed',results:qualityPlan(mode).map(p=>({id:p.id,label:p.label,status:'passed',durationMs:1}))}));
 for(const name of evidenceNames.filter(n=>!n.endsWith('/report.json'))){
  const file=name.split('/')[1];
  let value={revision,productionAccess:0,publication:'blocked',tableCount:100,rlsTables:100,physicalWorm:'not-qualified'};
  if(file.endsWith('-contract-ledger.json'))value.critical={remaining:0,newlyVisibleColumns:0};
  else{
   const line=runner.split('\n').find(l=>l.includes("save('"+file+"'"));
   assert.ok(line,file);
   for(const m of line.matchAll(/([A-Za-z_]\w*):'(passed|blocked|not-qualified)'/g))value[m[1]]=m[2];
   for(const m of line.matchAll(/([A-Za-z_]\w*):(\d+)(?=[,}])/g))value[m[1]]=Number(m[2]);
  }
  entries.set(name,encode(value));
 }
 return entries;
}
const collect=(entries,options={})=>inspectReception({revision,read:n=>{if(!entries.has(n))throw Object.assign(Error('missing'),{code:'ENOENT'});return entries.get(n);},...options});
test('all collected evidence is never itself authorization; independently pinned bytes still NO-GO',()=>{
 const m=syntheticEvidence(),{report,manifest}=collect(m);
 assert.equal(evidenceNames.length,21);assert.equal(report.passed,evidenceNames.length);assert.equal(report.technicalStatus,'automated-evidence-collected');
 assert.equal(report.decision,'NO-GO');assert.equal(report.publication,'blocked');
 const raw=encode(manifest),result=collect(m,{manifestRaw:raw,manifestPin:digest(raw)}).report;
 assert.equal(result.technicalStatus,'eligible-for-independent-technical-review');
 assert.equal(result.physicalWorm,'not-qualified');assert.equal(result.multisite,'not-qualified');assert.equal(result.institutionalDecision,'not-granted');
 assert.match(receiptMarkdown(result),/NO-GO/);
});
test('partial or stale evidence fails; cross-job SQL proof is required independently',()=>{
 const m=syntheticEvidence();m.delete('full/phase393a-g39-reception.json');
 const r=collect(m).report;assert.equal(r.technicalStatus,'incomplete');assert.ok(r.checks.some(c=>c.status==='missing'));
 assert.equal(collect(syntheticEvidence(),{revision:'b'.repeat(40)}).report.passed,0);
 assert.equal(collect(syntheticEvidence(),{revision:null}).report.passed,0);
});
test('duplicate steps, incomplete reports, critical SQL drift and hostile proof markers refuse qualification',()=>{
 for(const [file,mutate] of [
  ['full/report.json',r=>r.results.push(r.results[0])],
  ['full/report.json',r=>r.results.find(x=>x.id==='browser').status='skipped'],
  ['full/phase393a-g39-contract-ledger.json',r=>r.critical.remaining=1],
  ['full/phase393a-g39-reception.json',r=>r.recheckBinding='skipped'],
  ['full/phase393a-g32-public-verification.json',r=>r.publication='authorized'],
  ['full/phase393a-g33-public-gateway.json',r=>r.productionAccess=1],
 ]){const m=syntheticEvidence(),r=JSON.parse(m.get(file));mutate(r);m.set(file,encode(r));assert.equal(collect(m).report.technicalStatus,'incomplete',file);}
});
test('pin verifies exact bytes and strict coverage; tampering or duplicate manifest entries fail',()=>{
 const m=syntheticEvidence(),manifest=collect(m).manifest,raw=encode(manifest);
 m.set('quick/report.json',Buffer.concat([m.get('quick/report.json'),Buffer.from('\n')]));
 assert.ok(collect(m,{manifestRaw:raw,manifestPin:digest(raw)}).report.checks.some(x=>x.status==='pin-mismatch'));
 assert.throws(()=>collect(m,{manifestRaw:raw,manifestPin:'0'.repeat(64)}),/pin invalid/);
 const forged={...manifest,entries:[manifest.entries[0],...manifest.entries.slice(0,-1)]},f=encode(forged);
 assert.throws(()=>collect(m,{manifestRaw:f,manifestPin:digest(f)}),/manifest entry/);
});
test('CI collects historical G31–G39 evidence from its producing job without fabricating a second independent copy',()=>{
 const y=read('.github/workflows/tkd365-quality.yml');
 assert.match(y,/documentary-reception:/);assert.match(y,/needs: \[synthetic-regression, business-schema-quality, complete-quality\]/);
 // Historical G31–G39 SQL evidence stays in its producing full job. Only the
 // G44/G45 reports produced by full are copied into business for exact-SHA comparison.
 assert.match(y,/quality-results\/full\/\$file/);
 assert.match(y,/phase393a-g44-functional\.json/);assert.match(y,/phase393a-g45-period-close-race\.json/);
 assert.doesNotMatch(y,/cp quality-results\/full\/phase393a-g3[1-9]-/);
 assert.equal((y.match(/github\.event\.pull_request\.head\.sha \|\| github\.sha/g)||[]).length,4);
 assert.doesNotMatch(y,/apply-supabase|supabase db|deploy:/);assert.match(y,/contents: read/);
 assert.match(runner,/PHASE393A_G39_PROBES_PASSED/);
 const sql=read('scripts/schema/phase393a-g39-reception-candidate.sql');
 assert.match(sql,/LEFT JOIN LATERAL/);assert.match(sql,/phase393a_g39_witness_mirror_valid\(\)/);
 assert.match(sql,/REVOKE ALL ON FUNCTION/);assert.doesNotMatch(sql,/CREATE TABLE|GRANT EXECUTE|DELETE FROM/);
});
test('synthetic public gateway bursts 25/50/100: at most 24 concurrent upstream, bounded rejection, no account or PII',async t=>{
 const now=Date.parse('2026-12-30T00:00:00Z');
 const jwt='e30.'+Buffer.from(JSON.stringify({role:'tkd365_g33_gateway',exp:now/1000+600})).toString('base64url')+'.synthetic';
 const cfg=parseGatewayConfig({SUPABASE_URL:'https://fixture.invalid',SUPABASE_ANON_KEY:'fixture',TKD365_PUBLIC_VERIFY_GATEWAY_JWT:jwt,TKD365_PUBLIC_VERIFY_RATE_KEY:Buffer.alloc(32,9).toString('base64url')},now);
 assert.ok(cfg);
 const args={p_category:'document',p_reference:'11111111-1111-1111-1111-111111111111',p_fingerprint:'a'.repeat(64),p_number:null};
 for(const size of [25,50,100]){
  let release;const hold=new Promise(r=>{release=r;});let calls=0;
  const g=new PublicVerificationGateway(async(url,init)=>{
   calls++;assert.match(url,/^https:\/\/fixture\.invalid\/rest\/v1\/rpc\/phase393a_g33_verify$/);
   const body=JSON.parse(init.body);assert.deepEqual(Object.keys(body).sort(),[...Object.keys(args),'p_source_key'].sort());
   assert.match(body.p_source_key,/^[a-f0-9]{64}$/);await hold;
   return new Response(JSON.stringify({status:'unavailable'}));
  },()=>now);
  const start=performance.now(),promises=Array.from({length:size},(_,i)=>g.verify(cfg,'192.0.2.'+(i+1),null,args));
  assert.equal(calls,24);release();const r=await Promise.all(promises),ms=performance.now()-start;
  assert.equal(r.filter(x=>x.status===200).length,24);assert.equal(r.filter(x=>x.status===503).length,size-24);
  assert.ok(r.every(x=>x.body.status==='unavailable'&&!Object.hasOwn(x.body,'name')));
  t.diagnostic(`Synthetic concurrency ${size}: 24 accepted, ${size-24} safely refused; elapsed ${ms.toFixed(2)} ms (not production throughput)`);
 }
});
