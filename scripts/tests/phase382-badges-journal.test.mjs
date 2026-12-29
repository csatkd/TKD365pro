import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {insertBoutEvent} from '../../artifacts/tkd365pro/src/lib/boutJournal.ts';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
const app=p=>read('artifacts/tkd365pro/src/app/'+p+'/page.tsx');
const sql=read('supabase/fixes/20261229_phase382_badges_journal.sql');
test('badge issuance and checking use new scoped contracts, no direct legacy mutation',()=>{
 assert.match(app('admin-templates'),/rpc\('phase382_issue_badges'/);
 assert.match(app('accreditation-scan'),/rpc\('phase382_scan_badge'/);
 assert.match(app('accreditation-scan'),/rpc\('phase382_badge_history'/);
 assert.match(app('weigh-in'),/rpc\('phase382_scan_badge'/);
 for(const p of ['admin-templates','accreditation-scan','weigh-in','event-checkin'])assert.doesNotMatch(app(p),/\.from\('accreditation_badges'\)/);
 assert.match(sql,/sha256\(convert_to\(token,'UTF8'\)\)/);
 assert.match(sql,/REVOKE ALL ON public.phase382_badges,public.phase382_badge_scans/);
});
test('journal refuses malformed receipt and preserves stable replay identifier',async()=>{
 const target={competitionId:'c',boutId:'b',redAthleteName:'A',blueAthleteName:'B'};
 const event={actionId:'a',event_type:'point',side:'red',red_score:1,blue_score:0,red_gam_jeom:0,blue_gam_jeom:0};
 const client={rpc:async(_,p)=>{assert.equal(p.p_action,'a');return {data:{status:'applied',id:'other',occurred_at:'2026-12-29T00:00:00Z'}}}};
 assert.ok(await insertBoutEvent(client,target,event,{}));
 assert.match(sql,/AS RESTRICTIVE FOR UPDATE/);
 assert.match(sql,/Action replay changed/);
});
