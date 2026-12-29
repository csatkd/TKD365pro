import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {applyPublishedVersions,resolvePublishedRows} from '../../artifacts/tkd365pro/src/app/public-competition-results/publishedVersions.ts';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
const sql=read('supabase/fixes/20261229_phase389_versioned_awards.sql');
const rows=[{id:'a',final_rank:1,medal:'gold',ranking_points_awarded:100},{id:'b',final_rank:3,medal:'bronze',ranking_points_awarded:50}];
const payload={changes:[{result_id:'a',rank:3,medal:'bronze',points:50},{result_id:'b',rank:1,medal:'gold',points:100}],collective:[]};
test('a complex version projects bronze and points without mutating original results',()=>{
 const result=applyPublishedVersions(rows,payload);
 assert.deepEqual(result.results,[{id:'a',final_rank:3,medal:'bronze',ranking_points_awarded:50},{id:'b',final_rank:1,medal:'gold',ranking_points_awarded:100}]);
 assert.equal(rows[0].final_rank,1);
 assert.throws(()=>applyPublishedVersions(rows,{...payload,changes:[{result_id:'a',rank:3,medal:'gold',points:50}]}));
 assert.throws(()=>applyPublishedVersions(rows,{...payload,changes:[...payload.changes,payload.changes[0]]}));
});
test('published export resolution fails closed; drafts keep the prior behavior',async()=>{
 assert.deepEqual(await resolvePublishedRows({rpc:async()=>({data:false,error:null})},'c',rows),rows);
 await assert.rejects(resolvePublishedRows({rpc:async()=>({data:null,error:{}})},'c',rows));
 const client={rpc:async n=>({data:n==='phase384_public_competition'?true:payload,error:null})};
 assert.equal((await resolvePublishedRows(client,'c',[rows[1]],true))[0].final_rank,1);
 await assert.rejects(resolvePublishedRows(client,'c',[rows[1]]));
});
test('SQL uses a rank permutation, chain, dual control, idempotency and document status',()=>{
 for(const x of ['pg_advisory_xact_lock(365,61)','array_agg(c.before_rank ORDER BY c.before_rank)=array_agg(c.after_rank ORDER BY c.after_rank)','prior_revision','r.proposed_by=me','Stale review','phase389_simple_guard','ORDER BY e.revision DESC LIMIT 1','phase388_refresh_projection','dense_rank()','superseded','sha256','ENABLE ROW LEVEL SECURITY','Read only','GRANT EXECUTE ON FUNCTION public.phase389_issue(uuid,uuid) TO authenticated'])assert.ok(sql.includes(x),x);
 assert.doesNotMatch(sql,/UPDATE public\.competition_final_results\s+SET|UPDATE public\.federation_ranking_points_history\s+SET/);
});
test('official download escapes text and requires online server verification',()=>{
 const doc=read('artifacts/tkd365pro/src/app/public-competition-results/OfficialAwardDocument.tsx');
 assert.match(doc,/navigator\.onLine===false/);assert.match(doc,/phase389_award/);assert.match(doc,/&lt;/);assert.match(doc,/REMPLACÉE/);
 const ui=read('artifacts/tkd365pro/src/app/results-publication-gate/VersionedAwards.tsx');
 assert.match(ui,/navigator\.onLine===false/);assert.match(ui,/r\.proposed_by!==userId/);
});
