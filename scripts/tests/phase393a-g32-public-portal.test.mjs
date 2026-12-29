import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {isProtectedPath,resolveRedirect} from '../../artifacts/tkd365pro/src/lib/routeAccess.ts';
import {extractLicenseProofs,parseVerificationFragment,publicVerificationUrl,validatePublicDocumentReceipt,verificationArgs} from '../../artifacts/tkd365pro/src/lib/publicDocumentVerification.ts';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
const ref='393a3200-0000-4000-8000-000000000001',sha='a'.repeat(64);
const receipt={status:'verified',kind:'license',document_state:'issued',period:'within_dates',version:null,checked_at:'2026-12-29T12:00:00Z',receipt_id:ref,seal:sha,current_entitlement_verified:false};

test('public portal and old QR deep links have no authentication gate; private registries retain it',()=>{
 const routes=new Set(['/verify-documents','/verify-license','/verify-institutional','/institutional-registry','/license-registry','/athlete-dashboard','/verify-documents-private','/verify-documents/admin']);
 for(const path of ['/verify-documents','/verify-license','/verify-institutional']){
  assert.equal(isProtectedPath(path,routes),false);assert.equal(resolveRedirect(path,null,null,'',routes),null);
 }
 for(const path of ['/institutional-registry','/license-registry','/athlete-dashboard','/verify-documents-private','/verify-documents/admin'])assert.equal(isProtectedPath(path,routes),true);
 for(const route of ['/verify-documents','/verify-license','/verify-institutional'])assert.match(read('artifacts/tkd365pro/src/app'+route+'/page.tsx'),/PublicDocumentPortal/);
 assert.match(read('artifacts/tkd365pro/src/app/sign-up-login-screen/page.tsx'),/href="\/verify-documents"/);
 assert.match(read('artifacts/tkd365pro/src/app/tkd365-landing/page.tsx'),/href="\/verify-documents"/);
});
test('canonical QR fragment, no query, supported subdirectory and legacy token, no license number in links',()=>{
 const url=new URL(publicVerificationUrl('https://example.invalid','/tkd365/','license',ref,sha));
 assert.equal(url.pathname,'/tkd365/verify-documents');assert.equal(url.search,'');
 assert.deepEqual(parseVerificationFragment(url.hash,'document'),{category:'license',reference:ref,fingerprint:sha,number:''});
 assert.deepEqual(parseVerificationFragment('#token='+ref,'document'),{category:'document',reference:ref,fingerprint:'',number:''});
 for(const fragment of ['#ref='+ref+'&ref='+ref,'#token='+ref+'&ref='+ref,'#ref='+ref+'&name=private','#type=unknown&ref='+ref,'#ref='+ref+'&sha=bad'])
  assert.equal(parseVerificationFragment(fragment,'document').reference,'');
 assert.throws(()=>publicVerificationUrl('https://example.invalid','//evil.invalid/','document',ref,sha));
 assert.throws(()=>publicVerificationUrl('https://example.invalid','/','document',ref,'bad'));
});
test('public RPC argument binding rejects partial proofs and keeps printed numbers exact',()=>{
 assert.deepEqual(verificationArgs({category:'license',reference:ref.toUpperCase(),fingerprint:sha.toUpperCase(),number:' TKD-01 '}),
  {p_category:'license',p_reference:ref,p_fingerprint:sha,p_number:' TKD-01 '});
 assert.deepEqual(verificationArgs({category:'document',reference:ref,fingerprint:sha,number:'ignored'}),
  {p_category:'document',p_reference:ref,p_fingerprint:sha,p_number:null});
 for(const input of [{category:'license',reference:ref,fingerprint:sha,number:''},{category:'document',reference:ref,fingerprint:'bad',number:''},{category:'document',reference:'bad',fingerprint:sha,number:''}])assert.throws(()=>verificationArgs(input));
});
test('strict receipt allowlist distinguishes issued, superseded and revoked documents from participation rights',()=>{
 assert.deepEqual(validatePublicDocumentReceipt(receipt),receipt);
 const grade={...receipt,kind:'diplome_grade',document_state:'revoked',period:null,version:1};
 assert.deepEqual(validatePublicDocumentReceipt(grade),grade);
 assert.deepEqual(validatePublicDocumentReceipt({...grade,document_state:'superseded'}),{...grade,document_state:'superseded'});
 for(const status of ['busy','unavailable'])assert.deepEqual(validatePublicDocumentReceipt({status}),{status});
 for(const invalid of [{...receipt,name:'private'},{...receipt,athlete_id:ref},{...receipt,license_no:'private'},{...receipt,fingerprint:sha},{...receipt,current_entitlement_verified:true},{...receipt,version:1},{...grade,document_state:'issued'},{...grade,period:'within_dates'},{...grade,version:0},{...receipt,checked_at:'bad'},{status:'unavailable',detail:'private'},null,[]])assert.throws(()=>validatePublicDocumentReceipt(invalid));
});
test('only sealed license entries from the already-authorized passport are usable for QR generation',()=>{
 const proof={id:ref,number:'TKD-123',from:'2026-01-01',until:'2026-12-31',seal:sha};
 assert.deepEqual(extractLicenseProofs({season_licenses:[proof,{...proof,seal:'bad'},{...proof,athlete:'private'}]}),[proof]);
 assert.deepEqual(extractLicenseProofs({season_licenses:Array(101).fill(proof)}),[]);
 assert.deepEqual(extractLicenseProofs(null),[]);
 for(const p of ['components/GradePassport.tsx','components/PassportTrust.tsx','app/institutional-registry/page.tsx'])assert.match(read('artifacts/tkd365pro/src/'+p),/publicVerificationUrl\(/);
});
test('portal is online-only, clears URI fragments, uses only the G33 public gateway and excludes GA',()=>{
 const page=read('artifacts/tkd365pro/src/components/PublicDocumentPortal.tsx');
 assert.match(page,/navigator\.onLine===false/);assert.match(page,/history\.replaceState/);assert.match(page,/\/api\/public\/verify-document/);assert.doesNotMatch(page,/\.rpc\(/);
 assert.match(page,/addEventListener\('offline'/);assert.match(page,/AbortController/);
 assert.doesNotMatch(page,/localStorage|sessionStorage|phase391_check|phase39_check|phase393a_public_license_check/);
 const analytics=read('artifacts/tkd365pro/src/components/GoogleAnalytics.tsx');
 assert.match(analytics,/verify-documents\|verify-license\|verify-institutional/);assert.match(analytics,/if \(!hasGA \|\| privateProofPage\) return null/);
});
test('candidate is private by default, logs no lookup inputs, closes old public RPC and shares atomic quota',()=>{
 const sql=read('scripts/schema/phase393a-g32-public-verification-candidate.sql');
 assert.match(sql,/ON CONFLICT\(bucket\) DO UPDATE SET attempts=quota\.attempts\+1/);
 assert.match(sql,/WHERE quota\.attempts<120/);
 assert.match(sql,/GRANT EXECUTE ON FUNCTION public\.phase393a_g32_verify_document\(text,uuid,text,text\) TO anon,authenticated/);
 assert.match(sql,/REVOKE ALL ON FUNCTION public\.phase39_check\(uuid\),public\.phase391_check\(uuid\),public\.phase393a_public_license_check\(uuid,text,text\)/);
 assert.match(sql,/ENABLE ROW LEVEL SECURITY/g);
 assert.match(sql,/BEFORE UPDATE OR DELETE ON public\.phase393a_public_verification_receipts/);
 const table=sql.slice(sql.indexOf('CREATE TABLE public.phase393a_public_verification_receipts'),sql.indexOf('ALTER TABLE'));
 assert.doesNotMatch(table,/athlete_id|license_no|p_reference|p_number|p_fingerprint|ip_address|user_id/);
 const runner=read('scripts/schema/run-business-rehearsal.mjs');
 assert.ok(runner.indexOf("stage='phase393a-g32-license'")<runner.indexOf("stage='phase393a-g29-concurrency'"),'rollback-only G29 fixture must run before committed race fixtures');
 for(const probe of ['boundary','license','document','grade']) assert.match(runner,new RegExp('phase393a-g32-'+probe+'-probes.sql'));
});
