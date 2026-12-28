import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
test('notification candidate enforces actual authority, dates, registration and atomic unique receipts',()=>{
 const s=read('supabase/fixes/20261228_phase375_notifications.sql');
 assert.match(s,/PRIMARY KEY\(recipient,kind,subject_id,deadline,window_days\)/);
 assert.match(s,/ON CONFLICT\(recipient,kind,subject_id,deadline,window_days\) DO NOTHING/);
 assert.match(s,/IF NOT public\.phase375_federal_actor\(\)/);
 assert.match(s,/IF NOT public\.phase374_official_manager\(p_competition_id\)/);
 assert.match(s,/a\.license_expiry_date ELSE a\.insurance_expiry_date END=p_expiry_date/);
 assert.match(s,/e\.athlete_id=a\.id AND e\.competition_id=p_competition_id/);
 assert.match(s,/AS RESTRICTIVE FOR INSERT TO authenticated,anon/);
 assert.match(s,/Managed notification contents are immutable/);
});
test('neutral score archive explicitly scopes the actor and limits replay without writing scores',()=>{
 const s=read('supabase/fixes/20261228_phase375_score_conflict_archive.sql');
 assert.match(s,/r\.referee_id=u\.id AND r\.competition_id=p_competition_id/);
 assert.match(s,/r\.discipline=p_discipline AND r\.assignment_status::text='confirmed'/);
 assert.match(s,/r\.availability_status='available'/);
 assert.match(s,/ON CONFLICT \(actor_id, local_action_id\) DO NOTHING/);
 assert.match(s,/v_saved\.score_payload IS DISTINCT FROM p_score_payload/);
 assert.doesNotMatch(s,/UPDATE public\.(?:kyorugi|casse|poomsae)_match_pairings/);
});
test('API rejects invalid windows, requires authorized actor and does not report unconfirmed notifications',()=>{
 for(const route of ['expiry-notifications','competition-registration-reminders']){
  const s=read('artifacts/api-server/src/legacy/routes/email/'+route+'/route.ts');
  assert.match(s,/Fenêtre de notification invalide/);
  assert.match(s,/notificationError \|\| typeof notificationId !== 'string'/);
  assert.match(s,/phase375_federal_actor|phase374_official_manager/);
 }
 for(const route of ['license-expiry-cron','competition-reminders-cron']){
  const s=read('artifacts/api-server/src/legacy/routes/email/'+route+'/route.ts');
  assert.match(s,/runReminderCron/);
  assert.match(read('artifacts/api-server/src/legacy/routes/email/reminder-automation.ts'),/!res\.ok \|\| data\?\.success !== true/);
 }
});
