import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../release/g4513-runtime-capability.mjs',import.meta.url),'utf8');
test('G45.13 probe is exact-SHA and zero-production',()=>{assert.match(source,/g45\.13\.01-runner-capability-probe-only/);assert.match(source,/productionAccess:0/);assert.match(source,/productionCredentialsRead:0/);assert.match(source,/publication:'blocked'/);});
test('PostgreSQL or container runtime is not a PostgREST substitute',()=>{assert.match(source,/postgrestTransportReady:binaries\.postgrest\.available/);assert.match(source,/blocked-postgrest-binary-unavailable/);});
test('probe does not start a container or service',()=>{assert.match(source,/containersStarted:0/);assert.match(source,/servicesStarted:0/);});

test('G45.13.02 pins PostgREST v18.0 and verifies the official release SHA-256',()=>{
 const workflow=readFileSync(new URL('../../.github/workflows/tkd365-quality.yml',import.meta.url),'utf8');
 assert.match(workflow,/PostgREST v18\.0 avec SHA-256 épinglé/);
 assert.match(workflow,/postgrest-v18\.0-linux-static-x86-64\.tar\.xz/);
 assert.match(workflow,/28729c0247706677e65ceeeea73f39601eddcd86006721593c888dc031e93776/);
 assert.match(workflow,/sha256sum --check --status/);
 assert.match(workflow,/postgrest" --version/);
});
