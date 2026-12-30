import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolveRedirect,isProtectedPath} from '../../artifacts/tkd365pro/src/lib/routeAccess.ts';
import {canAccessGradePassagePage,getGradePassagePermissions} from '../../artifacts/tkd365pro/src/lib/gradePassageAccess.ts';
import {evaluateStagingLayout} from '../release/staging-isolation.mjs';
import {syntheticLayout} from '../release/staging-layout-fixtures.mjs';
import {buildG44,g44Sources,g44Tables} from '../schema/phase393a-g44-structure.mjs';

const profile=role=>({role,is_active:true,is_admin:false,is_super_admin:false,is_independent_organizer:false,profile_completed_at:'2026-01-01T00:00:00Z'});
const user={email:'synthetic@g44.invalid',email_confirmed_at:'2026-01-01T00:00:00Z',user_metadata:{role:'federation',is_admin:true,is_super_admin:true}};
const roles=['athlete','club','ligue','federation','coach','arbitre','maitre'];
const publicPaths=['/verify-license','/verify-institutional','/verify-documents'];
const protectedPaths=['/license-registry','/athlete-license-renewal','/passage-grades','/certificate-generator','/club-finance','/competition-command-center','/tatami-scoring','/super-admin-documentary-trust','/verify-documents/private'];
const known=new Set([...publicPaths,...protectedPaths]);
test('G44 public verification exact aliases require neither signup nor account; protected variants do',()=>{
 for(const p of publicPaths){
  assert.equal(isProtectedPath(p,known),false);
  assert.equal(resolveRedirect(p,null,null,'',known),null);
  assert.equal(resolveRedirect(p+'/',null,null,'',known),null);
 }
 for(const p of protectedPaths){assert.ok(resolveRedirect(p,null,null,'',known)?.startsWith('/sign-up-login-screen?redirect='));}
});
test('G44 spoofed auth metadata cannot access administrative trust or direct score entry',()=>{
 for(const role of roles){
  const row=profile(role);
  assert.notEqual(resolveRedirect('/super-admin-documentary-trust',user,row,'',known),null,role);
  assert.equal(resolveRedirect('/tatami-scoring',user,row,'',known)===null,role==='arbitre',role);
 }
 assert.notEqual(resolveRedirect('/tatami-scoring',user,{...profile('arbitre'),is_active:false},'',known),null);
 assert.notEqual(resolveRedirect('/tatami-scoring',user,{...profile('arbitre'),is_independent_organizer:true},'',known),null);
 assert.notEqual(resolveRedirect('/tatami-scoring',user,null,'',known),null);
});
test('G44 athlete never enters club finance or administrative certificate generator; active club can load own circuit route',()=>{
 for(const p of ['/club-finance','/certificate-generator','/license-registry','/competition-command-center']){
  assert.notEqual(resolveRedirect(p,user,profile('athlete'),'',known),null,p);
 }
 assert.equal(resolveRedirect('/athlete-license-renewal',user,profile('athlete'),'',known),null);
 assert.equal(resolveRedirect('/club-finance',user,profile('club'),'',known),null);
});
test('G44 grade client capabilities are not federal authorization: clubs and coaches submit but cannot approve',()=>{
 for(const role of ['club','coach']){
  assert.equal(canAccessGradePassagePage({role,isActive:true,clubId:'synthetic-club'}),true);
  assert.equal(canAccessGradePassagePage({role,isActive:true,clubId:null}),false);
  assert.equal(canAccessGradePassagePage({role,isActive:false,clubId:'synthetic-club'}),false);
  const p=getGradePassagePermissions(role);
  assert.equal(p.canCreate,true);assert.equal(p.canApprove,false);assert.equal(p.canRecordResult,false);
 }
 for(const role of ['federation','ligue','maitre'])assert.equal(canAccessGradePassagePage({role,isActive:false,clubId:null,isSuperAdmin:true}),false);
});
const revision='a'.repeat(40);
for(const target of ['cpanel','vps']){
 const check=(x)=>evaluateStagingLayout(x.topology,x.web,x.api,{revision,target,fixture:true});
 test('G44 '+target+': isolated synthetic configuration accepted, production remains blocked',()=>{
  const x=syntheticLayout(revision,target);const r=check(x);
  assert.equal(r.status,'configuration-reviewable');assert.equal(r.publication,'blocked');assert.equal(r.stagingApproval,'not-granted');
  assert.equal(r.liveVerification,'required');
 });
 test('G44 '+target+': production project, overlapping roots, secret in web, external bind, unpaired cron rejected',()=>{
  const scenarios=[
   x=>{x.topology.restore.projectRef=x.topology.production.projectRef},
   x=>{x.topology.hosting.staging.secretRoot=x.topology.hosting.staging.webRoot+'/private'},
   x=>{x.web.VITE_SUPABASE_ANON_KEY=x.api.SUPABASE_SERVICE_ROLE_KEY},
   x=>{x.api.TKD365_BIND_HOST='0.0.0.0'},
   x=>{x.api.CRON_SECRET='abc123XYZ_'.repeat(5)},
   x=>{x.web.DATABASE_URL='synthetic-not-allowed'},
  ];
  for(const change of scenarios){const x=syntheticLayout(revision,target);change(x);assert.equal(check(x).status,'blocked');}
 });
}
test('G44 server templates keep API and operator-only metrics separate from SPA fallback',()=>{
 const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
 const ht=read('deploy/cpanel/.htaccess.example'),ng=read('deploy/vps/nginx-staging.conf.example'),unit=read('deploy/vps/tkd365-staging.service.example');
 assert.ok(ht.indexOf('^api/+ops')>=0&&ht.indexOf('^api/+ops')<ht.indexOf('RewriteRule ^ index.html'));
 assert.match(ht,/\^\(\?:api\|rest\/v1\|auth\/v1\|storage\/v1/);
 assert.match(ng,/location ~\* \^\/api\/\+ops/);
 assert.match(ng,/proxy_pass http:\/\/127\.0\.0\.1:5199;/);
 assert.match(ng,/location \/assets\/ \{ try_files \$uri =404; \}/);
 assert.match(unit,/^User=tkd365-staging$/m);assert.match(unit,/^NoNewPrivileges=true$/m);assert.match(unit,/^ProtectSystem=strict$/m);
});
test('G44 rejects absent, wrong or altered provenance before SQL; allowlist has no historical grants or data',()=>{
 assert.equal(g44Sources.length,8);assert.equal(g44Tables.length,3);
 for(const source of g44Sources)assert.match(source[3],/^[a-f0-9]{64}$/);
 assert.throws(()=>buildG44({statements:new Map()}),/source mismatch/);
 const [path,kind,object,pin]=g44Sources[0];
 assert.throws(()=>buildG44({statements:new Map([[path+':'+pin,{kind,object,variant:'unspecified',sql:'DROP TABLE public.clubs;'}]])}),/source mismatch/);
 assert.deepEqual(g44Sources.map(x=>x[1]),['type','type','type','table','table','table','alter-table','alter-table']);
});
