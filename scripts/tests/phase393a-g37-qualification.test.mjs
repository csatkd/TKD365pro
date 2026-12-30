import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,randomUUID} from 'node:crypto';
import {readFileSync,mkdtempSync,mkdirSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {digest,publicIdentity,ZERO} from '../release/g34-trust-chain.mjs';
import {loadWitnessPolicy,parseAnchorBody,signAnchor,anchorTimestampBytes,qualifyLogicalPair,verifyAnchorChain} from '../release/g37-witness.mjs';
import {qualityPlan} from '../quality/plan.mjs';
import {isProtectedPath,canAccessProtectedPathForProfile} from '../../artifacts/tkd365pro/src/lib/routeAccess.ts';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
const key=()=>{const k=generateKeyPairSync('ed25519');return {...publicIdentity(k.publicKey),pem:k.privateKey.export({type:'pkcs8',format:'pem'})};};
const roots=[key(),key(),key()],witnesses=[key(),key(),key()];
const pub=({id,spki})=>({id,spki}),raw=Buffer.from(JSON.stringify({schema:'tkd365.g37.witness-policy.v1',witnesses:witnesses.map(pub)})),trust={roots:roots.map(pub)};
const policy=loadWitnessPolicy(raw,digest(raw),trust),sha='a'.repeat(64),body=JSON.stringify({schema:'tkd365.g37.anchor-body.v1',sequence:1,previous_sha256:ZERO,subject_kind:'integrity_audit',subject_id:randomUUID(),subject_sha256:sha,ledger_head:ZERO});
test('independent witness policy pinned, separate from G34 root identities and duplicate keys',()=>{
 assert.equal(policy.witnesses.length,3);assert.throws(()=>loadWitnessPolicy(raw,'f'.repeat(64),trust),/WITNESS_PIN/);
 for(const keys of [[roots[0],witnesses[0],witnesses[1]],[witnesses[0],witnesses[0],witnesses[2]]]){
  const p=Buffer.from(JSON.stringify({schema:'tkd365.g37.witness-policy.v1',witnesses:keys.map(pub)}));assert.throws(()=>loadWitnessPolicy(p,digest(p),trust),/INDEPENDENT_WITNESS/);
 }
});
test('exact independent subject and prior head required before witness signing',()=>{
 assert.equal(parseAnchorBody(body).subject_sha256,sha);
 assert.throws(()=>signAnchor(body,witnesses[0].pem,policy,'f'.repeat(64),ZERO,1),/ANCHOR_PIN/);
 assert.throws(()=>signAnchor(body,witnesses[0].pem,policy,sha,'f'.repeat(64),1),/ANCHOR_PIN/);
 assert.throws(()=>signAnchor(body,roots[0].pem,policy,sha,ZERO,1),/WITNESS_NOT_PINNED/);
 assert.throws(()=>parseAnchorBody(JSON.stringify({...JSON.parse(body),extra:'private'})),/ANCHOR_BODY/);
});
test('quorum requires distinct signatures on exact SQL bytes',()=>{
 const a=signAnchor(body,witnesses[0].pem,policy,sha,ZERO,1),b=signAnchor(body,witnesses[1].pem,policy,sha,ZERO,1);
 assert.deepEqual(anchorTimestampBytes(body,[a,b],policy),anchorTimestampBytes(body,[b,a],policy));
 assert.throws(()=>anchorTimestampBytes(body,[a,a],policy),/WITNESS_QUORUM/);
 assert.throws(()=>anchorTimestampBytes(body+' ',[a,b],policy),/WITNESS_SIGNATURE/);
 assert.throws(()=>verifyAnchorChain([],policy,trust,[],sha),/ANCHOR_CHECKPOINT/);
});
test('logical recovery pair requires four separate custody/output trees and two run IDs',()=>{
 const d=mkdtempSync(join(tmpdir(),'tkd365-g37-paths-'));
 try{const a=join(d,'a'),b=join(d,'b');mkdirSync(a);mkdirSync(b);
  assert.throws(()=>qualifyLogicalPair({backupA:a,backupB:a,restoreA:join(d,'r'),restoreB:join(d,'s')}),/SITE_ISOLATION/);
  assert.throws(()=>qualifyLogicalPair({backupA:a,backupB:b,restoreA:join(a,'r'),restoreB:join(d,'s')}),/SITE_ISOLATION/);
  const id=randomUUID();assert.throws(()=>qualifyLogicalPair({backupA:a,backupB:b,restoreA:join(d,'r'),restoreB:join(d,'s'),runA:id,runB:id}),/DISTINCT_RUNS/);
 }finally{rmSync(d,{force:true,recursive:true});}
});
test('G37 qualification only modifies private governance; no release authorization or public login',()=>{
 for(const p of ['/verify-documents','/verify-license','/verify-institutional'])assert.equal(isProtectedPath(p),false);
 assert.equal(isProtectedPath('/super-admin-qualification'),true);
 assert.equal(canAccessProtectedPathForProfile('/super-admin-qualification',{role:'federation',is_active:true,is_super_admin:false}),false);
 const sql=read('scripts/schema/phase393a-g37-qualification-candidate.sql');
 assert.match(sql,/tkd365_g37_auditor NOLOGIN NOINHERIT NOBYPASSRLS/);assert.match(sql,/tkd365_g37_witness NOLOGIN NOINHERIT NOBYPASSRLS/);
 assert.match(sql,/phase393a_history_immutable/);assert.match(sql,/a\.snapshot IS DISTINCT FROM public\.phase393a_g37_full_check/);
 assert.match(sql,/e\.actor IS NOT DISTINCT FROM me/);assert.match(sql,/'publication','blocked'/);assert.match(sql,/'physical_worm','not-qualified'/);
 assert.match(sql,/CREATE OR REPLACE FUNCTION public\.phase393a_g36_scan/);
 assert.match(read('scripts/schema/run-business-rehearsal.mjs'),/PHASE393A_G37_PROBES_PASSED/);
 assert.ok(qualityPlan('quick')[0].command.some(x=>x.includes('phase393a-g37-qualification')));
 assert.doesNotMatch(read('artifacts/tkd365pro/src/components/PublicDocumentPortal.tsx'),/phase393a_g37|G37/);
 assert.match(read('artifacts/tkd365pro/src/app/super-admin-qualification/page.tsx'),/useSuperAdminGuard/);
});
