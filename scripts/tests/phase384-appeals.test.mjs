import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {verifyPhase384} from '../schema/phase384-provenance.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url));
const read=p=>readFileSync(root+p,'utf8');
const sql=read('supabase/fixes/20261229_phase384_appeals.sql');
test('historical structural extracts are pinned, no historical permissions replayed',()=>{
 assert.equal(verifyPhase384(root,sql),33);
 assert.throws(()=>verifyPhase384(root,sql.replace('ADD COLUMN evidence_notes TEXT;','ADD COLUMN evidence_notes INTEGER;')));
});
test('appeal pages avoid direct writes and legacy proof paths',()=>{
 for(const p of ['coach-score-dispute-review','federation-dispute-review','director-match-dispute-review','federation-director-appeals']){
  const s=read('artifacts/tkd365pro/src/app/'+p+'/page.tsx');
  assert.match(s,/applyAppeal\(supabase/);
  assert.doesNotMatch(s,/\.from\('(competition_protests|formal_appeal_timeline_events|bracket_matches|match_score_summary|notifications|bracket_rollback_log)'\)\s*\.(insert|update|upsert|delete)/);
  assert.doesNotMatch(s,/\.from\('federation-documents'\)/);
 }
 const helper=read('artifacts/tkd365pro/src/lib/phase384-appeals.ts');
 assert.match(helper,/data\?\.status !== 'applied'/);
 assert.match(helper,/createSignedUrl\(path, 60\)/);
 assert.match(helper,/upsert: false/);
});
test('appeals lock publication and categories are server-validated as atomic batch',()=>{
 assert.match(sql,/OR phase384_correction_pending/);
 assert.match(sql,/old\.escalated_by IS DISTINCT FROM auth\.uid\(\)/);
 assert.match(sql,/old\.updated_at IS DISTINCT FROM p_expected/);
 assert.match(sql,/phase383_publication_ready\(p_competition\)/);
 const s=read('artifacts/tkd365pro/src/app/results-validation-publisher/page.tsx');
 assert.match(s,/rpc\('phase384_leaderboards'/);
 assert.doesNotMatch(s,/\.from\('leaderboard_publish_log'\)\s*\.upsert/);
});
