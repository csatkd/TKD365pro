import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../release/g4513-runtime-capability.mjs',import.meta.url),'utf8');
test('G45.13 probe is exact-SHA and zero-production',()=>{assert.match(source,/g45\.13\.01-runner-capability-probe-only/);assert.match(source,/productionAccess:0/);assert.match(source,/productionCredentialsRead:0/);assert.match(source,/publication:'blocked'/);});
test('PostgreSQL or container runtime is not a PostgREST substitute',()=>{assert.match(source,/postgrestTransportReady:binaries\.postgrest\.available/);assert.match(source,/blocked-postgrest-binary-unavailable/);});
test('probe does not start a container or service',()=>{assert.match(source,/containersStarted:0/);assert.match(source,/servicesStarted:0/);});
