import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isProtectedPath, resolveRedirect } from '../../artifacts/tkd365pro/src/lib/routeAccess.ts';
import { validatePublicLicenseVerification } from '../../artifacts/tkd365pro/src/lib/publicLicenseVerification.ts';
import { readFileSync } from 'node:fs';

test('the license verifier is public, but institutional and athlete pages remain protected',()=>{
 const routes=new Set(['/verify-license','/license-registry','/athlete-dashboard']);
 assert.equal(isProtectedPath('/verify-license',routes),false);
 assert.equal(resolveRedirect('/verify-license',null,null,'',routes),null);
 assert.equal(isProtectedPath('/license-registry',routes),true);
 assert.equal(isProtectedPath('/athlete-dashboard',routes),true);
 const login=readFileSync(new URL('../../artifacts/tkd365pro/src/app/sign-up-login-screen/page.tsx',import.meta.url),'utf8');
 assert.match(login,/href="\/verify-license"/);
});
test('public verifier rejects any extra or personally identifying response fields',()=>{
 const receipt={status:'verified',period:'within_dates',current_entitlement_verified:false};
 assert.deepEqual(validatePublicLicenseVerification(receipt),receipt);
 assert.deepEqual(validatePublicLicenseVerification({status:'unavailable'}),{status:'unavailable'});
 for(const payload of [{...receipt,athlete_id:'private'},{...receipt,name:'private'},{...receipt,current_entitlement_verified:true},{status:'unavailable',reason:'private'},null,[]])assert.throws(()=>validatePublicLicenseVerification(payload));
});
