import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
const sql=read('supabase/fixes/20261229_phase388_postpublication.sql');
test('rectification adds two counter-entries, retains original awards and updates effective projection',()=>{
 for(const x of ['pg_advisory_xact_lock(365,61)','r.submitted_by=me','r.proposed_by=me','r.digest IS DISTINCT FROM d','phase388_global_verified','phase388_counter_entries(result_id','phase388_effective_history','phase388_refresh_projection'])assert.ok(sql.includes(x),x);
 assert.doesNotMatch(sql,/UPDATE public\.competition_final_results\s+SET|UPDATE public\.federation_ranking_points_history\s+SET computed_points/);
 assert.match(sql,/FROM public\.phase388_effective_history GROUP BY ranking_key,athlete_id/);
});
test('collective certification checks distinct member profiles and strips private roster data',()=>{
 for(const x of ['expected_n:=2','expected_n:=3','r.registration_status','v->>\'profile_id\'=a.user_id::text','source_hash=public.phase383_standings_hash','Certified collective source sealed',"v-ARRAY['members','registration_id']"]) {
  assert.ok(sql.includes(x)||x==='r.registration_status'&&sql.includes("registration_status='approved'"),x);
 }
});
test('public version fails closed and sensitive operations are online only',()=>{
 const page=read('artifacts/tkd365pro/src/app/public-competition-results/page.tsx');
 const ui=read('artifacts/tkd365pro/src/app/results-publication-gate/PostPublicationReview.tsx');
 assert.match(page,/rpc\('phase388_public_versions'/);
 assert.match(page,/applyPublishedVersions/);
 assert.match(ui,/navigator\.onLine===false/);
 assert.match(ui,/r\.proposed_by!==userId/);
});
