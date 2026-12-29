import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {verifyPhase385} from '../schema/phase385-provenance.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url));
const read=p=>readFileSync(root+p,'utf8');
const sql=read('supabase/fixes/20261229_phase385_reconciliation.sql');
test('historical ranking tables are pinned without historical policies',()=>{
 assert.equal(verifyPhase385(root,sql),2);
 assert.throws(()=>verifyPhase385(root,sql.replace('gold_medals       integer','gold_medals       text')));
});
test('correction is independently approved, preview bound, replay safe, fail closed',()=>{
 for(const s of ['a.director_decided_by IS NOT DISTINCT FROM auth.uid()','p_hash IS DISTINCT FROM hash','phase385_reconciliation_receipts','Derived or generated results require separate reconciliation','Canonical score changed or frozen','Downstream match already engaged or inconsistent','Corrected source is sealed'])assert.ok(sql.includes(s));
 const page=read('artifacts/tkd365pro/src/app/federation-director-appeals/page.tsx');
 assert.match(page,/preview\?\.status !== 'preview'/);
 assert.match(page,/p_hash: preview.hash/);
 assert.match(page,/data.row.phase384_correction_pending !== false/);
});
test('notice is recipient-only, no PII payload, rankings use persisted standings',()=>{
 assert.match(sql,/VALUES\(nid,a.submitted_by,'appeal_decision'/);
 assert.match(sql,/phase385_notification_recipient_cap/);
 assert.match(sql,/ON CONFLICT\(appeal_id\) DO NOTHING/);
 assert.match(sql,/FROM public.competition_final_results WHERE competition_id=p_competition_id AND medal IS NOT NULL GROUP BY athlete_club/);
});
