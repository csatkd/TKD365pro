import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {signGradeArchive,verifyGradeArchive} from '../../artifacts/api-server/src/legacy/gradeArchive.ts';
import {validateVerification} from '../../artifacts/tkd365pro/src/lib/institutionalVerification.ts';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
test('Ed25519 signed archive rejects modified bytes, substituted key and non-current receipt',()=>{
 const pair=generateKeyPairSync('ed25519'),other=generateKeyPairSync('ed25519');
 const pem=pair.privateKey.export({type:'pkcs8',format:'pem'}),pub=pair.publicKey.export({type:'spki',format:'pem'});
 const receipt={kind:'diplome_grade',id:'39140000-0000-0000-0000-000000000001',status:'current',version:1,fingerprint:'a'.repeat(64),issued_at:'2026-12-29T00:00:00Z',payload:{name:'Synthetic',target_belt:'bleue'}};
 const a=signGradeArchive(receipt,pem);
 assert.equal(verifyGradeArchive(a,pub),true);
 assert.equal(verifyGradeArchive(a,other.publicKey.export({type:'spki',format:'pem'})),false);
 const tampered=Buffer.from(a.content,'base64');tampered[tampered.length-2]^=1;
 assert.equal(verifyGradeArchive({...a,content:tampered.toString('base64')},pub),false);
 assert.throws(()=>signGradeArchive({...receipt,status:'pending'},pem));
 assert.throws(()=>signGradeArchive(receipt,'bad key'));
});
test('grade QR verification rejects personal fields and accepts the new minimal kind',()=>{
 const v={status:'current',kind:'diplome_grade',version:1,fingerprint:'a'.repeat(64)};
 assert.deepEqual(validateVerification(v),v);assert.throws(()=>validateVerification({...v,athlete:'minor'}));
});
test('private grade and mandate paths require independent approval and locked exact recipient',()=>{
 const sql=read('supabase/fixes/20261229_phase391_grade_passport.sql');
 for(const x of ["r.published IS TRUE","r.decision::text='réussi'","action_type='results_published'","phase391_guard_valid","date_of_birth+interval '18 years'","pg_advisory_xact_lock(365,63)","Independent current approval required","ON CONFLICT DO NOTHING","ENABLE ROW LEVEL SECURITY","phase39_no_rewrite"])assert.ok(sql.includes(x),x);
 const ui=read('artifacts/tkd365pro/src/components/GradePassport.tsx');assert.match(ui,/navigator\.onLine===false/);assert.doesNotMatch(ui,/localStorage|sessionStorage/);
 const route=read('artifacts/api-server/src/legacy/routes/email/exam-approval-certificates/route.ts');assert.match(route,/phase391_registry/);assert.match(route,/Cache-Control/);assert.doesNotMatch(route,/api\.resend|fetch\(/);
});
