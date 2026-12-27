import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { selectPssTarget, buildManualPssPayload, classifyManualPssOutcome } from '../../artifacts/tkd365pro/src/lib/pssManualSubmission.ts';
const scope={owner:'referee-a',competition_id:'12345678-1234-4234-9234-123456789012',tatami_number:2};
const match='23456789-2345-4234-9234-234567890123';
const row={competition_id:scope.competition_id,tatami_number:2,id:'34567890-3456-4234-9234-345678901234',current_match_id:match,round_number:2,updated_at:'2027-01-01T10:00:00.000Z',red_athlete:'Rouge',blue_athlete:'Bleu'};
const target=selectPssTarget(scope,[row]);
test('manual PSS accepts only a unique verified target in the operator scope',()=>{
  assert.equal(target?.match_id,match); assert.equal(target?.round_number,2);
  for(const rows of [null,[],[row,row],[{...row,current_match_id:null}],[{...row,round_number:0}],[{...row,updated_at:null}],[{...row,tatami_number:3}],[{...row,competition_id:'foreign'}]]) assert.equal(selectPssTarget(scope,rows),null);
  assert.equal(selectPssTarget({...scope,owner:''},[row]),null);
});
test('manual PSS rejects stale accounts, competitions and tatamis',()=>{
  for(const s of [{...scope,owner:'referee-b'},{...scope,competition_id:'foreign'},{...scope,tatami_number:3}]) assert.equal(buildManualPssPayload(s,target,{}),null);
  assert.equal(buildManualPssPayload(scope,null,{}),null);
});
test('manual PSS builds an explicit score payload without arbitrary fields or credentials',()=>{
  const p=buildManualPssPayload(scope,target,{red_score:3,blue_score:7,api_key:'secret',raw_payload:{secret:'secret'}});
  assert.equal(p.match_id,match);assert.equal(p.round_number,2);assert.equal(p.red_score,3);assert.equal(p.blue_score,7);
  assert.equal(p.pss_source,'manual');assert.equal(p.expected_session_version,row.updated_at);assert.equal(p.time_remaining_secs,null);
  assert.doesNotMatch(JSON.stringify(p),/secret|owner|api_key|raw_payload/);
});
test('manual PSS refuses fractional, negative and nonfinite scores rather than coercing',()=>{
  for(const value of [-1,NaN,Infinity,1.5,2147483648,'4']) assert.equal(buildManualPssPayload(scope,target,{red_score:value}),null);
  assert.equal(buildManualPssPayload(scope,target,{time_remaining_secs:-1}),null);
});
test('manual PSS distinguishes confirmed, recorded, denied, conflict and uncertain outcomes',()=>{
  assert.equal(classifyManualPssOutcome(200,{success:true,feed_id:'feed',synchronized:true}),'synchronized');
  assert.equal(classifyManualPssOutcome(200,{success:true,feed_id:'feed',synchronized:false}),'recorded');
  for(const s of [400,401,403]) assert.equal(classifyManualPssOutcome(s,null),'denied');
  assert.equal(classifyManualPssOutcome(409,null),'conflict');
  for(const status of [500,502,202,200]) assert.equal(classifyManualPssOutcome(status,{success:true}),'uncertain');
});
test('manual UI uses only the guarded webhook for mutations and avoids blind retry',()=>{
  const source=readFileSync(new URL('../../artifacts/tkd365pro/src/app/pss-interface/page.tsx',import.meta.url),'utf8');
  const save=source.slice(source.indexOf('const saveManualFeed'),source.indexOf('const inputClass'));
  assert.match(save,/fetch\('\/api\/pss\/webhook'/);
  assert.match(save,/session\.user\.id !== operatorId/);
  assert.match(save,/submissionUncertain/);
  assert.doesNotMatch(save,/\.insert\(|\.update\(|\.upsert\(/);
});
