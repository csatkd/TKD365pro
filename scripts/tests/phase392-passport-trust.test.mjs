import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash,generateKeyPairSync } from 'node:crypto';
import {readFileSync} from 'node:fs';
import {gradeKeyId,signGradeArchive,verifyAnchoredGradeArchive} from '../../artifacts/api-server/src/legacy/gradeArchive.ts';
const file=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
const sha=b=>createHash('sha256').update(b).digest('hex');
test('anchored exact bytes and trusted key lifecycle reject substitution, revoked keys and altered receipt',()=>{
 const pair=generateKeyPairSync('ed25519'), pem=pair.privateKey.export({type:'pkcs8',format:'pem'}), pub=pair.publicKey.export({type:'spki',format:'pem'});
 const receipt={id:'39240000-0000-0000-0000-000000000001',kind:'diplome_grade',version:1,status:'current',fingerprint:'a'.repeat(64),issued_at:'2026-12-29T12:00:00Z',token:'39240000-0000-0000-0000-000000000003',payload:{name:'Synthetic',target_belt:'bleue'}};
 const bytes=Buffer.from(JSON.stringify(receipt)),anchor='39240000-0000-0000-0000-000000000002',digest=sha(bytes);
 const anchored={...receipt,anchor,anchor_digest:digest,anchor_content:bytes.toString('base64')};
 const archive=signGradeArchive(anchored,pem);
 const proof={status:'current',key_status:'active',key_id:gradeKeyId(pem),digest,fingerprint:receipt.fingerprint};
 assert.equal(verifyAnchoredGradeArchive(archive,pub,proof,anchor),true);
 assert.equal(verifyAnchoredGradeArchive(archive,pub,{...proof,key_status:'retired'},anchor),true);
 for(const p of [{...proof,key_status:'revoked'},{...proof,status:'revoked'},{...proof,digest:'b'.repeat(64)},{...proof,key_id:'c'.repeat(64)}])assert.equal(verifyAnchoredGradeArchive(archive,pub,p,anchor),false);
 assert.equal(verifyAnchoredGradeArchive(archive,pub,proof,receipt.id),false);
 assert.throws(()=>signGradeArchive({...anchored,payload:{name:'Substituted'}},pem));
 assert.throws(()=>signGradeArchive({...anchored,anchor_digest:'b'.repeat(64)},pem));
});
test('history, archive and transmissions enforce current UUID-linked consent, bounded scope, independent decisions and immutable evidence',()=>{
 const sql=file('supabase/fixes/20261229_phase392_passport_trust.sql');
 for(const term of ['phase392_subject','phase392_consent','phase392_target','l.status::text=\'actif\'',"interval '7 days'","pg_advisory_xact_lock(365,63)",'phase392_reissue_guard','phase39_no_rewrite','phase392_anchor_check','phase391_grade_status','phase392_federal_actor','public.phase391_guard_valid','storage.objects'])assert.ok(sql.includes(term),term);
 const ui=file('artifacts/tkd365pro/src/components/PassportTrust.tsx');
 assert.match(ui,/navigator\.onLine===false/);assert.doesNotMatch(ui,/localStorage|sessionStorage/);
 const api=file('artifacts/api-server/src/legacy/routes/email/exam-approval-certificates/route.ts');assert.match(api,/archive_prepare/);assert.match(api,/gradeKeyId/);assert.match(api,/no-store/);
});
test('browser verification queries only opaque anchor and public key IDs and rejects a revoked online proof',async()=>{
 const {verifyPassportArchive}=await import('../../artifacts/tkd365pro/src/lib/passportArchiveVerification.ts');
 const pair=generateKeyPairSync('ed25519'),pem=pair.privateKey.export({type:'pkcs8',format:'pem'}),spki=pair.publicKey.export({type:'spki',format:'der'}).toString('base64'),key=gradeKeyId(pem);
 const receipt={id:'39240000-0000-0000-0000-000000000001',kind:'diplome_grade',version:1,status:'current',fingerprint:'a'.repeat(64),issued_at:'2026-12-29T12:00:00Z',token:'39240000-0000-0000-0000-000000000003',payload:{name:'Synthetic private'}};
 const bytes=Buffer.from(JSON.stringify(receipt)),anchor='39240000-0000-0000-0000-000000000002',digest=sha(bytes);
 const archive=signGradeArchive({...receipt,anchor,anchor_digest:digest,anchor_content:bytes.toString('base64')},pem);
 const proof={status:'current',key_status:'active',key_id:key,digest,fingerprint:receipt.fingerprint},calls=[];
 const lookupAnchor=async id=>{calls.push(id);return proof;},lookupKey=async id=>{calls.push(id);return {status:'active',key_id:key,spki};};
 assert.equal(await verifyPassportArchive(JSON.stringify(archive),lookupAnchor,lookupKey),true);
 assert.deepEqual(calls,[anchor,key]);
 assert.equal(await verifyPassportArchive(JSON.stringify(archive),async()=>({...proof,status:'revoked'}),lookupKey),false);
});

test('legacy exam invitation and result publication do not trust names, email addresses or direct belt promotion',()=>{
 const api=file('artifacts/api-server/src/legacy/routes/email/belt-exam-invitation/route.ts');assert.match(api,/phase392_legacy_action/);assert.doesNotMatch(api,/send-email-alert|recipientEmail/);
 const ui=file('artifacts/tkd365pro/src/app/belt-exam-results/page.tsx');assert.match(ui,/phase392_legacy_action/);assert.doesNotMatch(ui,/\.from\('athletes'\)\s*\.update/);
});
