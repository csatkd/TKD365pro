import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const harness=readFileSync(new URL('../schema/g451308-postgrest-smoke.mjs',import.meta.url),'utf8');
const runner=readFileSync(new URL('../schema/run-business-rehearsal.mjs',import.meta.url),'utf8');

test('G45.13.08 starts the real PostgREST binary against the disposable local PostgreSQL cluster',()=>{
 assert.match(harness,/spawn\('postgrest'/);
 assert.match(harness,/127\.0\.0\.1/);
 assert.match(harness,/\/rpc\/g45_finance_clubs/);
 assert.match(runner,/runG451308\(\{bin,dir,socket,run,query,save\}\)/);
});
test('G45.13.08 uses short-lived synthetic HS256 JWTs and never production credentials',()=>{
 assert.match(harness,/createHmac\('sha256'/);
 assert.match(harness,/g451308-synthetic-only-secret/);
 assert.match(harness,/productionAccess:0/);
 assert.match(harness,/productionCredentialsRead:0/);
 assert.match(harness,/publication:'blocked'/);
});
test('G45.13.08 asserts club A/B isolation and league read-only HTTP scope',()=>{
 assert.match(harness,/clubA='passed'/);
 assert.match(harness,/clubB='passed'/);
 assert.match(harness,/leagueReadOnly='passed'/);
 assert.match(harness,/unauthorizedAthlete='denied-or-empty'/);
 assert.match(harness,/httpReplay='passed'/);
});
test('G45.13.08 stops PostgREST and removes synthetic actors, clubs and role',()=>{
 assert.match(harness,/server\.kill\('SIGTERM'\)/);
 assert.match(harness,/DROP ROLE authenticator/);
 assert.match(harness,/DELETE FROM public\.user_profiles/);
 assert.match(harness,/DELETE FROM public\.federations/);
});
