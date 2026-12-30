import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validateVerification,verificationUrl} from '../../artifacts/tkd365pro/src/lib/institutionalVerification.ts';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
test('QR is fragment-only and public verification fails closed on extra personal fields',()=>{
 const token='39000000-0000-0000-0000-000000000012';
 const url=new URL(verificationUrl('https://example.invalid',token));
 assert.equal(url.search,'');assert.equal(url.hash,'#token='+token);assert.throws(()=>verificationUrl(url.origin,'bad'));
 const v={status:'current',kind:'diplome_medaille',version:1,fingerprint:'a'.repeat(64)};
 assert.deepEqual(validateVerification(v),v);
 for(const bad of [{...v,name:'Minor'},{...v,version:0},{...v,status:'pending'},{...v,fingerprint:'x'},{status:'not_found',recipient:'a'}])assert.throws(()=>validateVerification(bad));
 assert.deepEqual(validateVerification({status:'not_found'}),{status:'not_found'});
});
test('institutional candidate has distinct private and public grants and immutable event ledger',()=>{
 const sql=read('supabase/fixes/20261229_phase39_institutional.sql');
 for(const x of ['r.proposed_by=me','phase39_hash','pg_advisory_xact_lock(365,61)','BEFORE UPDATE OR DELETE','recipient=me','superseded','GRANT EXECUTE ON FUNCTION public.phase39_check(uuid) TO anon,authenticated','AS RESTRICTIVE','phase39_legacy_version AFTER INSERT'])assert.ok(sql.includes(x),x);
});
test('client draft and online-only issuance, both upload paths are opaque',()=>{
 const draft=read('artifacts/tkd365pro/src/app/certificate-generator/page.tsx');
 assert.match(draft,/BROUILLON NON CERTIFI/);
 assert.match(read('artifacts/tkd365pro/src/app/institutional-registry/page.tsx'),/navigator\.onLine===false/);
 assert.match(read('artifacts/tkd365pro/src/app/verify-institutional/page.tsx'),/PublicDocumentPortal/);
 assert.match(read('artifacts/tkd365pro/src/components/PublicDocumentPortal.tsx'),/navigator\.onLine===false/);
 for(const route of ['documents-repository','federation-repository'])assert.match(read('artifacts/tkd365pro/src/app/'+route+'/page.tsx'),/crypto\.randomUUID\(\)/);
});

test('legacy email route never trusts client-specified recipients or sends uncertified mail',()=>{
 const route=read('artifacts/api-server/src/legacy/routes/email/competition-certificates/route.ts');
 assert.doesNotMatch(route,/api\.resend|fetch\(|athleteEmail/);
 assert.match(route,/status:409/);
});
