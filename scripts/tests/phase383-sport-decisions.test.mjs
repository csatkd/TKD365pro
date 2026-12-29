import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {readCatalog} from '../schema/source-catalog.mjs';
import {verifyPhase383} from '../schema/phase383-provenance.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url));
const read=p=>readFileSync(root+p,'utf8');
const sql=read('supabase/fixes/20261229_phase383_sport_decisions.sql');
const page=p=>read('artifacts/tkd365pro/src/app/'+p+'/page.tsx');
test('four literal column extracts are pinned to historical DO without replaying it',async()=>{
 const rev=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
 const c=await readCatalog(root,rev);
 assert.equal(verifyPhase383(c,sql),4);
 assert.throws(()=>verifyPhase383(c,sql.replace('bout_id uuid;','bout_id text;')));
});
test('claims and reviews route through server decisions, no direct score or audit writes',()=>{
 for(const [p,table,rpc] of [['protests-claims','match_protests','phase383_protest'],['event-orchestration','match_protests','phase383_protest'],['match-result-validation','match_result_validations','phase383_match_review'],['director-results-approval','director_results_approvals','phase383_director_review']]){
 const s=page(p);assert.ok(s.includes(".rpc('"+rpc+"'"));assert.doesNotMatch(s,new RegExp("\\.from\\('"+table+"'\\)\\s*\\.(insert|update|upsert|delete)"));
 }
 assert.doesNotMatch(page('match-result-validation'),/\.from\('match_result_audit_trail'\)\s*\.(insert|update|upsert|delete)/);
 assert.match(sql,/phase383_score_freeze BEFORE UPDATE OR DELETE/);
 assert.match(sql,/old\.reviewed_by=auth\.uid\(\)/);
 assert.match(sql,/p_expected/);
});
test('official publication requires positive server response and offline score draft is preserved on failed verification',()=>{
 const api=read('artifacts/api-server/src/legacy/routes/competition/workflow-transition/route.ts');
 assert.match(api,/rpc\('phase383_publication_ready'/);
 assert.match(api,/readyError \|\| ready !== true/);
 assert.match(page('arbiter-score-submission'),/scoreLocked !== false/);
 assert.match(sql,/phase383_snapshot_hash=public\.phase383_standings_hash/);
});
