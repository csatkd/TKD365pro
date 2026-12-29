import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
const sql=read('supabase/fixes/20261229_phase387_ranking_reconciliation.sql');
const previous=read('supabase/fixes/20261229_phase386_federal_rankings.sql');
test('uses the exact previous signed source hash and individual mirror rules',()=>{
 const hash=previous.slice(previous.indexOf(' hash:=encode('),previous.indexOf(' SELECT * INTO receipt'));
 assert.ok(sql.includes(hash));
 const mirror=previous.slice(previous.indexOf(' IF EXISTS(\n WITH mirrors AS'),previous.indexOf(" THEN RAISE EXCEPTION 'Specialist standings"));
 assert.ok(sql.includes(mirror));
 assert.match(sql,/EXCEPT ALL SELECT \* FROM actual/);
});
test('legacy certification and projection repair require separate independent review and sealed ledger',()=>{
 for(const term of ['pg_advisory_xact_lock(365,61)','r.proposed_by=auth.uid()','p_digest IS DISTINCT FROM digest','unverified_global_history','orphan_aggregate','verified_source_changed','phase387_history_guard','history_source_mismatch','phase387_ranking_reviews SET status'])assert.ok(sql.includes(term),term);
 assert.doesNotMatch(sql,/UPDATE public\.federation_ranking_points_history|DELETE FROM public\.federation_ranking_points_history|UPDATE public\.competition_final_results/);
});
test('UI is online only, identity and competition keyed, and uses the reviewed endpoint',()=>{
 const ui=read('artifacts/tkd365pro/src/app/results-publication-gate/RankingReconciliation.tsx');
 const gate=read('artifacts/tkd365pro/src/app/results-publication-gate/page.tsx');
 assert.match(ui,/navigator\.onLine===false/);
 assert.match(ui,/controller\.signal\.aborted/);
 assert.match(ui,/digest!==preview\.digest/);
 assert.match(gate,/key=\{user\.id\+': '\+selectedComp\}|key=\{user\.id\+':'\+selectedComp\}/);
 assert.match(gate,/canReconcileRanking && user && selectedComp/);
});
