import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {verifyPhase386} from '../schema/phase386-provenance.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url));
const read=p=>readFileSync(root+p,'utf8');
const sql=read('supabase/fixes/20261229_phase386_federal_rankings.sql');
test('ranking schema sources are pinned and no historical DML is imported',()=>{
 assert.equal(verifyPhase386(root,sql),6);
 assert.throws(()=>verifyPhase386(root,sql.replace('ADD COLUMN IF NOT EXISTS discipline text','ADD COLUMN IF NOT EXISTS discipline uuid')));
});
test('ranking uses signed sources, transaction lock, stable identity and receipt',()=>{
 for(const s of ['phase383_federal()','phase383_publication_ready(p_competition)','pg_advisory_xact_lock(365,61)','profile:','Legacy ranking requires reconciliation','Signed points differ from historical rules','Ranking receipt missing','Specialist standings require identity reconciliation'])assert.ok(sql.includes(s),s);
});
test('API uses only atomic ranking RPC and no client-provided points or forced bypass',()=>{
 const route=read('artifacts/api-server/src/legacy/routes/competition/compute-federal-rankings/route.ts');
 assert.match(route,/rpc\('phase386_rank', \{ p_competition: body.competition_id \}\)/);
 assert.doesNotMatch(route,/\.insert\(|\.update\(|rpc\('snapshot_federation_ranking_points/);
});
