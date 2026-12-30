import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,generateKeyPairSync} from 'node:crypto';
import {readFileSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';
import {digest,publicIdentity,ZERO} from '../release/g34-trust-chain.mjs';
import {verifyCampaign,loadGovernancePolicy,signLifecycle,lifecycleTimestampBytes,verifyLifecycle,validateQualificationEvidence} from '../release/g38-qualification.mjs';
import {qualityPlan} from '../quality/plan.mjs';
import {isProtectedPath,canAccessProtectedPathForProfile} from '../../artifacts/tkd365pro/src/lib/routeAccess.ts';
const bytes=x=>Buffer.from(JSON.stringify(x)),pin=x=>digest(bytes(x)),h='a'.repeat(64),revision='a'.repeat(40);
const now=Date.now(),utc=n=>new Date(n).toISOString().replace('.000Z','Z'),micro=n=>new Date(n).toISOString().replace('.000Z','.000000Z');
const start=Math.floor(now/3600000)*3600000-30*3600000,cap=start+24*3600000;
function makeCampaign(n=2){
 const id=randomUUID(),parts=[];let prior=ZERO;
 for(let i=0;i<n;i++){
  const s={schema:'tkd365.g38.segment.v1',id:randomUUID(),campaign_id:id,sequence:i+1,from:utc(start+i*60000),until:utc(start+(i+1)*60000),previous_sha256:prior,snapshot:{archives:1,events:10,jobs:1,errors:0,archives_sha256:h,events_sha256:h,jobs_sha256:h},captured_at:micro(cap)};
  const sp=pin(s),r={schema:'tkd365.g38.recheck.v1',id:randomUUID(),segment_id:s.id,segment_sha256:sp,snapshot:s.snapshot,matches:true,checked_at:micro(cap+1000)};
  parts.push({segmentRaw:bytes(s),segmentPin:sp,recheckRaw:bytes(r),recheckPin:pin(r)});prior=sp;
 }
 const c={schema:'tkd365.g38.campaign-seal.v1',campaign_id:id,from:utc(start),until:utc(start+n*60000),segment_count:n,archives:n,events:n*10,jobs:n,segment_tip:prior,segment_root:digest(parts.map(x=>x.segmentPin+x.recheckPin).join('')),sealed_at:micro(cap+2000),scope:'stored-digests-recording-time',publication:'blocked'};
 return {c,parts};
}
test('segmented independent evidence: 1000 segments, exact counts, chain and root; no release flag',()=>{
 const {c,parts}=makeCampaign(1000);const v=verifyCampaign(bytes(c),pin(c),parts);assert.equal(v.events,10000);assert.equal(v.segment_count,1000);assert.equal(v.publication,'blocked');
});
test('missing or reordered segment, poisoned pin, mismatched recheck and zero coverage fail closed',()=>{
 const {c,parts}=makeCampaign();
 assert.throws(()=>verifyCampaign(bytes(c),'f'.repeat(64),parts),/INDEPENDENT_PIN/);
 assert.throws(()=>verifyCampaign(bytes(c),pin(c),parts.slice(1)),/CAMPAIGN_SHAPE/);
 assert.throws(()=>verifyCampaign(bytes(c),pin(c),[...parts].reverse()),/SEGMENT_CHAIN/);
 const r=JSON.parse(parts[0].recheckRaw);r.matches=false;const changed=[{...parts[0],recheckRaw:bytes(r),recheckPin:pin(r)},parts[1]];
 assert.throws(()=>verifyCampaign(bytes(c),pin(c),changed),/RECHECK_BINDING/);
 assert.throws(()=>verifyCampaign(bytes({...c,segment_root:h}),pin({...c,segment_root:h}),parts),/CAMPAIGN_COVERAGE/);
});
const key=()=>{const k=generateKeyPairSync('ed25519');return {...publicIdentity(k.publicKey),pem:k.privateKey.export({type:'pkcs8',format:'pem'})};};
const pub=({id,spki})=>({id,spki});
test('separate governance roots, pins and exact witness lifecycle signatures',()=>{
 const g=[key(),key(),key()],t=[key(),key(),key()],w=[key(),key(),key()],trust={roots:t.map(pub)},raw=bytes({schema:'tkd365.g38.governance-policy.v1',roots:g.map(pub)});
 const p=loadGovernancePolicy(raw,digest(raw),trust);
 assert.throws(()=>loadGovernancePolicy(raw,digest(raw),trust,[g[0].id]),/GOVERNANCE_INDEPENDENCE/);
 assert.throws(()=>loadGovernancePolicy(raw,'f'.repeat(64),trust),/INDEPENDENT_PIN/);
 const b=JSON.stringify({schema:'tkd365.g38.witness-event-body.v1',sequence:1,previous_sha256:ZERO,request_id:randomUUID(),action:'initialize',roster:w.map(pub).sort((a,b)=>a.id<b.id?-1:1),target_id:null});
 const a=signLifecycle(b,g[0].pem,p,digest(b),ZERO,1),z=signLifecycle(b,g[1].pem,p,digest(b),ZERO,1);
 assert.deepEqual(lifecycleTimestampBytes(b,[a,z],p),lifecycleTimestampBytes(b,[z,a],p));
 assert.throws(()=>lifecycleTimestampBytes(b,[a,a],p),/GOVERNANCE_QUORUM/);
 assert.throws(()=>lifecycleTimestampBytes(b+' ',[a,z],p),/GOVERNANCE_SIGNATURE/);
 assert.throws(()=>signLifecycle(b,g[0].pem,p,h,ZERO,1),/WITNESS_PIN/);
 assert.throws(()=>verifyLifecycle([],p,trust,h),/WITNESS_CHECKPOINT/);
});
test('external infrastructure evidence contract: no lab release, distinct sites and revision',()=>{
 const e={schema:'tkd365.g38.external-evidence.v1',revision,kind:'physical_multisite',scope:'laboratory',assessor_sha256:h,
 checks:['separate_sites','site_loss','network_loss','restore_integrity','rpo_rto_measurement','independent_observer'].map(criterion=>({criterion,verdict:'passed',proof_sha256:h})),site_ids:[h,'b'.repeat(64)],measured_at:utc(cap)};
 const v=validateQualificationEvidence(bytes(e),pin(e),revision);assert.equal(v.scope,'laboratory');assert.equal(v.publication,'blocked');assert.equal(v.physical_claims,'subject_to_independent_validation');
 const bad={...e,site_ids:[h,h]};assert.throws(()=>validateQualificationEvidence(bytes(bad),pin(bad),revision),/SITE_INDEPENDENCE/);
 assert.throws(()=>validateQualificationEvidence(bytes(e),pin(e),'b'.repeat(40)),/EVIDENCE_SHAPE/);
 const failed={...e,checks:e.checks.map((x,i)=>i===0?{...x,verdict:'failed'}:x)};assert.equal(validateQualificationEvidence(bytes(failed),pin(failed),revision).verdict,'failed');
});
test('G38 isolated SQL contract and public free anonymous routes remain unchanged',()=>{
 for(const p of ['/verify-documents','/verify-license','/verify-institutional'])assert.equal(isProtectedPath(p),false);
 assert.equal(isProtectedPath('/super-admin-industrialization'),true);
 assert.equal(canAccessProtectedPathForProfile('/super-admin-industrialization',{role:'federation',is_active:true,is_super_admin:false}),false);
 const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8'),sql=read('scripts/schema/phase393a-g38-industrialization-candidate.sql');
 assert.match(sql,/phase393a_history_immutable/);assert.match(sql,/tkd365_g38_attestor NOLOGIN NOINHERIT NOBYPASSRLS/);assert.match(sql,/Campaign coverage incomplete/);
 assert.match(sql,/phase393a_g38_anchor_status\(p_envelope,p_trusted_at,true\)/);
 assert.match(sql,/'publication','blocked'/);assert.match(sql,/x\.revision|e\.revision=p_revision/);
 assert.match(read('scripts/schema/run-business-rehearsal.mjs'),/PHASE393A_G38_PROBES_PASSED/);
 assert.ok(qualityPlan('quick')[0].command.some(x=>x.includes('phase393a-g38-industrialization')));
 assert.match(read('artifacts/tkd365pro/src/app/super-admin-industrialization/page.tsx'),/useSuperAdminGuard/);
 assert.doesNotMatch(read('artifacts/tkd365pro/src/components/PublicDocumentPortal.tsx'),/phase393a_g38|G38/);
});

test('G38 offline campaign CLI reads exact file pins and refuses altered evidence',()=>{
 const d=mkdtempSync(join(tmpdir(),'tkd365-g38-cli-'));
 try{
  const {c,parts}=makeCampaign(),sealFile=join(d,'seal.json'),indexFile=join(d,'index.json');
  writeFileSync(sealFile,bytes(c));const index=parts.map((x,i)=>{const segmentFile=join(d,'segment-'+i+'.json'),recheckFile=join(d,'recheck-'+i+'.json');writeFileSync(segmentFile,x.segmentRaw);writeFileSync(recheckFile,x.recheckRaw);return {segmentFile,segmentPin:x.segmentPin,recheckFile,recheckPin:x.recheckPin};});writeFileSync(indexFile,bytes(index));
  const cli=new URL('../release/g38-qualification.mjs',import.meta.url).pathname,run=()=>execFileSync(process.execPath,[cli,'campaign',sealFile,pin(c),indexFile],{stdio:['ignore','pipe','pipe'],timeout:15000});
  assert.equal(JSON.parse(run()).segment_count,2);writeFileSync(index[0].segmentFile,'altered');assert.throws(run);
 }finally{rmSync(d,{recursive:true,force:true});}
});
