import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {readCatalog} from '../schema/source-catalog.mjs';
import {verifyPhase381} from '../schema/phase381-provenance.mjs';
import {insertBoutEvent,loadBoutEvents} from '../../artifacts/tkd365pro/src/lib/boutJournal.ts';
const root=fileURLToPath(new URL('../../',import.meta.url));
const read=p=>readFileSync(root+p,'utf8');
const candidate=read('supabase/fixes/20261229_phase381_event_draw.sql');
test('historical column extracts and foreign key actions are pinned',async()=>{
 const rev=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
 const catalog=await readCatalog(root,rev);
 assert.equal(verifyPhase381(catalog,candidate),3);
 assert.throws(()=>verifyPhase381(catalog,candidate.replace('ON DELETE CASCADE','ON DELETE SET NULL')));
});
test('event mutations use RPC only and never invent a badge binding',()=>{
 const s=read('artifacts/tkd365pro/src/app/event-checkin/page.tsx');
 assert.match(s,/rpc\('phase381_event_arrive'/);assert.match(s,/rpc\('phase381_event_leave'/);
 assert.match(s,/holder\.holder_role !== 'athlete' \|\| holder\.badge_id/);
 assert.doesNotMatch(s,/\.from\('event_checkins'\)\s*\.(insert|update|upsert|delete)/);
 assert.doesNotMatch(candidate,/CREATE TABLE[^;]*accreditation_badges/i);
 assert.match(candidate,/r\.user_id=a\.user_id[^;]+r\.registration_status::text='approved'/);
});
test('draw sends raw persisted snapshot and requires server receipt',()=>{
 const s=read('artifacts/tkd365pro/src/app/tirages-au-sort/page.tsx');
 assert.match(s,/sourceBracketData: existing\?\.bracket_data/);
 assert.match(s,/p_expected: draw\.sourceBracketData/);
 assert.match(s,/rpc\('phase381_publish_draw'/);
 assert.doesNotMatch(s,/\.from\('bracket_approval_requests'\)\s*\.(insert|update|upsert|delete)/);
 assert.match(candidate,/r\.submitted_by=auth\.uid\(\)/);
});
test('journal refuses missing or ambiguous target before accessing the backend',async()=>{
 const client={from(){throw Error('must not query');}}; const ev={event_type:'point',red_score:1,blue_score:0,red_gam_jeom:0,blue_gam_jeom:0};
 const target={competitionId:'c',redAthleteName:'A',blueAthleteName:'B'};
 assert.ok(await insertBoutEvent(client,target,ev,{}));
 assert.ok(await insertBoutEvent(client,{...target,boutId:'a',pairingId:'b'},ev,{}));
 assert.deepEqual(await loadBoutEvents(client,{boutId:'a',pairingId:'b'}),[]);
});
test('journal uses scoped RPC without client actor or participant identity',async()=>{
 let record;const client={rpc:async(n,x)=>{assert.equal(n,'phase382_append_bout');record=x;return {data:{status:'applied',id:x.p_action,occurred_at:'2026-12-29T00:00:00Z'},error:null}}};
 const result=await insertBoutEvent(client,{competitionId:'c',pairingId:'p',redAthleteName:'A',blueAthleteName:'B'},{actionId:'action',event_type:'point',side:'red',red_score:1,blue_score:0,red_gam_jeom:0,blue_gam_jeom:0},{id:'actor'});
 assert.equal(result,null);assert.equal(record.p_pairing,'p');assert.equal(record.p_action,'action');assert.ok(!('recorded_by' in record)&&!('athlete_id' in record));
});
