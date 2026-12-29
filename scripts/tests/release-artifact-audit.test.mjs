import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp,mkdir,writeFile,rm,symlink } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { auditArtifacts,configurationFindings,matchArtifactManifest,FIXTURE_ORIGIN,FIXTURE_KEY } from '../release/artifact-audit.mjs';
import { staticRoute,exerciseStaticBuild } from '../release/static-rehearsal.mjs';
const env={NODE_ENV:'production',PORT:'5199',BASE_PATH:'/',VITE_SUPABASE_URL:FIXTURE_ORIGIN,SUPABASE_URL:FIXTURE_ORIGIN,VITE_SUPABASE_ANON_KEY:FIXTURE_KEY,SUPABASE_ANON_KEY:FIXTURE_KEY};
async function example(t){
  const root=await mkdtemp(path.join(os.tmpdir(),'tkd365-artifact-test-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const webDir=path.join(root,'web'),apiDir=path.join(root,'api');
  await mkdir(path.join(webDir,'assets'),{recursive:true});await mkdir(apiDir);
  await writeFile(path.join(webDir,'index.html'),'<html><head><script src="/assets/index-test.js"></script></head><body><div id="root"></div></body></html>');
  await writeFile(path.join(webDir,'manifest.json'),'{}');
  await writeFile(path.join(webDir,'sw.js'),'// fixture');
  await writeFile(path.join(webDir,'assets/index-test.js'),JSON.stringify([FIXTURE_ORIGIN,FIXTURE_KEY]));
  await writeFile(path.join(apiDir,'index.mjs'),'export {};');
  return {webDir,apiDir,env,mode:'fixture'};
}
test('verified fixture manifest reports metrics but is never publishable',async t=>{
  const result=await auditArtifacts(await example(t));
  assert.equal(result.status,'passed');assert.equal(result.publication,'blocked');
  assert.equal(result.web.number,4);assert.equal(result.api.number,1);
  assert.ok(result.metrics.initialGzipBytes>0);assert.match(result.web.treeSha256,/^[a-f0-9]{64}$/);
  assert.ok(!JSON.stringify(result).includes(FIXTURE_KEY));
  assert.ok(!JSON.stringify(result).includes(FIXTURE_ORIGIN));
});
test('tampered, extra or missing assets fail trusted manifest comparison',async t=>{
  const fixture=await example(t);
  const original=await auditArtifacts(fixture);
  assert.ok(matchArtifactManifest(original,await auditArtifacts(fixture)));
  await writeFile(path.join(fixture.webDir,'assets/index-test.js'),JSON.stringify([FIXTURE_ORIGIN,FIXTURE_KEY,'tampered']));
  assert.equal(matchArtifactManifest(original,await auditArtifacts(fixture)),false);
  await rm(path.join(fixture.webDir,'sw.js'));
  assert.equal((await auditArtifacts(fixture)).status,'failed');
});
test('secret patterns, public source maps and symlinks fail closed, without credential echo',async t=>{
  const fixture=await example(t);
  const secret='sb_secret_'+ 'x'.repeat(35);
  await writeFile(path.join(fixture.webDir,'assets/secret.js'),secret);
  await writeFile(path.join(fixture.webDir,'assets/index.js.map'),'{}');
  await symlink(path.join(fixture.apiDir,'index.mjs'),path.join(fixture.webDir,'symlink.js'));
  const result=await auditArtifacts(fixture);
  assert.equal(result.status,'failed');
  assert.ok(result.findings.includes('web:SECRET_KEY_PATTERN'));
  assert.ok(result.findings.includes('web:FORBIDDEN_FILE'));
  assert.ok(result.findings.includes('web:SYMLINK'));
  assert.ok(!JSON.stringify(result).includes(secret));
});
test('legacy service-role token in web assets is detected, not printed',async t=>{
  const fixture=await example(t);
  const token=Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url')+'.'+Buffer.from(JSON.stringify({role:'service_role',ref:'fixture'})).toString('base64url')+'.'+'x'.repeat(43);
  await writeFile(path.join(fixture.webDir,'assets/unsafe.js'),token);
  const result=await auditArtifacts(fixture);
  assert.ok(result.findings.includes('web:PRIVILEGED_JWT_PATTERN'));
  assert.ok(!JSON.stringify(result).includes(token));
});
test('candidate must match explicitly confirmed project and public browser keys',()=>{
  const ref='syntheticproject',origin='https://'+ref+'.supabase.co',key='sb_publishable_'+ 'x'.repeat(32);
  const good={...env,TKD365_EXPECTED_SUPABASE_ORIGIN:origin,SUPABASE_URL:origin,VITE_SUPABASE_URL:origin,SUPABASE_ANON_KEY:key,VITE_SUPABASE_ANON_KEY:key};
  assert.deepEqual(configurationFindings('candidate',good),[]);
  assert.ok(configurationFindings('candidate',{...good,VITE_SUPABASE_URL:'https://different.supabase.co'}).includes('PROJECT_ORIGIN_MISMATCH'));
  assert.ok(configurationFindings('candidate',{...good,VITE_SUPABASE_ANON_KEY:'sb_secret_'+ 's'.repeat(32)}).includes('NON_PUBLIC_OR_WRONG_PROJECT_KEY'));
  assert.ok(configurationFindings('candidate',{...good,VITE_DB_PASSWORD:'dont-print'}).includes('PRIVILEGED_BROWSER_VARIABLE'));
  assert.ok(configurationFindings('candidate',env).includes('PROJECT_ORIGIN_MISMATCH'));
});
test('fixture files cannot be relabelled as production candidate',async t=>{
  const fixture=await example(t),origin='https://syntheticproject.supabase.co',key='sb_publishable_'+ 'x'.repeat(32);
  const result=await auditArtifacts({...fixture,mode:'candidate',env:{...env,TKD365_EXPECTED_SUPABASE_ORIGIN:origin,VITE_SUPABASE_URL:origin,SUPABASE_URL:origin,VITE_SUPABASE_ANON_KEY:key,SUPABASE_ANON_KEY:key}});
  assert.ok(result.findings.includes('web:FIXTURE_IN_CANDIDATE'));assert.equal(result.status,'failed');
});
test('fallback never masks API or asset misses; route normalization rejects traversal',()=>{
  assert.deepEqual(staticRoute('/competition-command-center'),{file:'index.html',navigation:true});
  assert.equal(staticRoute('/api/healthz').status,404);
  assert.equal(staticRoute('/.env').status,404);
  assert.equal(staticRoute('/../private').status,404);
  assert.deepEqual(staticRoute('/assets/absent.js'),{file:'assets/absent.js',navigation:false});
});
test('bounded parallel static rehearsal verifies content and error routing',async t=>{
  const fixture=await example(t);
  const r=await exerciseStaticBuild(fixture.webDir,{requests:24,concurrency:4});
  assert.equal(r.errors,0);assert.equal(r.requests,24);assert.equal(r.deniedPathsCorrect,true);
  await assert.rejects(exerciseStaticBuild(fixture.webDir,{requests:1001}),/Invalid synthetic bounds/);
});
test('missing direct JS and wrong fixture config fail closed',async t=>{
  const fixture=await example(t);
  await rm(path.join(fixture.webDir,'assets/index-test.js'));
  const r=await auditArtifacts({...fixture,env:{...env,VITE_SUPABASE_URL:'https://other.invalid'}});
  assert.ok(r.findings.includes('FIXTURE_ENV_MISMATCH'));
  assert.ok(r.findings.includes('web:MISSING_REFERENCED_ASSET'));
});

test('retired paid AI references fail the build audit in both web and API artifacts',async t=>{
  const fixture=await example(t);
  await writeFile(path.join(fixture.webDir,'assets/old.js'), 'fetch("/api/ai/chat-completion")');
  await writeFile(path.join(fixture.apiDir,'old.mjs'), 'fetch("https://api.anthropic.com/v1/messages")');
  const r=await auditArtifacts(fixture);
  assert.equal(r.status,'failed');
  assert.ok(r.findings.includes('web:RETIRED_PAID_AI_REFERENCE'));
  assert.ok(r.findings.includes('api:RETIRED_PAID_AI_REFERENCE'));
});


test('public SEO metadata never advertises unsupported athlete or club totals',async()=>{
  const {readFile}=await import('node:fs/promises');
  const {fileURLToPath}=await import('node:url');
  const html=await readFile(fileURLToPath(new URL('../../artifacts/tkd365pro/index.html',import.meta.url)),'utf8');
  assert.doesNotMatch(html,/\b12\s*847\b|847\s+clubs/i);
  assert.match(html,/<html lang="fr">/);
  assert.match(html,/<meta name="description" content="[^"]{40,}"/);
  assert.match(html,/<meta property="og:description" content="[^"]{40,}"/);
  assert.match(html,/<meta name="twitter:description" content="[^"]{40,}"/);
});
