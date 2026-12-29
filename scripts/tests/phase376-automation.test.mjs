import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {dispatchClaimedBatch,validCronCredentials,configuredReminderOrigin} from '../../artifacts/api-server/src/legacy/routes/email/reminder-delivery.ts';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
const claim={p_kind:'license',p_athlete:'a',p_subject:'a',p_deadline:'2027-01-04',p_window:7};
test('cron requires dual credentials and pinned account; never derives origin from request',()=>{
 const env={CRON_SECRET:'secret-test',TKD365_CRON_USER_ID:'10000000-0000-0000-0000-000000000001'};
 assert.equal(validCronCredentials(new Headers({authorization:'Bearer secret-test'}),env),null);
 assert.equal(validCronCredentials(new Headers({authorization:'Bearer a.b.c','x-cron-secret':'wrong'}),env),null);
 assert.equal(validCronCredentials(new Headers({authorization:'Bearer a.b.c','x-cron-secret':'secret-test'}),env).userId,env.TKD365_CRON_USER_ID);
 assert.throws(()=>configuredReminderOrigin('https://a.invalid@b.invalid'));
 assert.equal(configuredReminderOrigin('https://recette.invalid/'),'https://recette.invalid');
});
test('delivery acquired exactly once; confirmed replay does not invoke transport',async()=>{
 let sends=0,state='new';
 const client={rpc:async(name,args)=>{
  if(name==='phase376_claim_email'){if(state==='new'){state='claimed';return {data:{state:'acquired',id:'claim'}}}return {data:{state}}}
  state=args.p_confirmed?'confirmed':'uncertain';return {data:true};
 }};
 await dispatchClaimedBatch(client,claim,async()=>{sends++});
 await dispatchClaimedBatch(client,claim,async()=>{sends++});
 assert.equal(sends,1);
});
test('error or unknown dispatch never automatically retries',async()=>{
 let sends=0,state='new';
 const client={rpc:async(name,args)=>{
  if(name==='phase376_claim_email'){if(state==='new'){state='claimed';return {data:{state:'acquired',id:'claim'}}}return {data:{state}}}
  state=args.p_confirmed?'confirmed':'uncertain';return {data:true};
 }};
 await assert.rejects(dispatchClaimedBatch(client,claim,async()=>{sends++;throw Error('unknown')}));
 await assert.rejects(dispatchClaimedBatch(client,claim,async()=>{sends++}));
 assert.equal(sends,1);assert.equal(state,'uncertain');
});
test('canonical workflow recipients and confirmed scheduler toggle',()=>{
 const route=read('artifacts/api-server/src/legacy/routes/competition/workflow-step-notify/route.ts');
 assert.match(route,/phase376_workflow_recipients/);assert.doesNotMatch(route,/\.from\('event_registrations'\)/);
 const page=read('artifacts/tkd365pro/src/app/federation-event-scheduler/page.tsx');
 assert.match(page,/\.eq\('updated_at', event.updated_at\)\.select\('id,registration_open,updated_at'\)/);
 const sql=read('supabase/fixes/20261228_phase376_event_automation.sql');
 assert.match(sql,/ADD COLUMN IF NOT EXISTS registration_open boolean NOT NULL DEFAULT false/);
 assert.match(sql,/UNIQUE\(kind,athlete_id,subject_id,deadline,window_days\)/);
});
