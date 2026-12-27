import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { parsePssScorePayload, processPssFeed } from '../../artifacts/api-server/src/legacy/routes/pss/webhook/payload.ts';
const competition='12345678-1234-4234-9234-123456789012';
const match='23456789-2345-4234-9234-234567890123';
const otherMatch='34567890-3456-4234-9234-345678901234';
const timestamp='2027-01-01T10:00:00.000Z';
const session={id:'session-1',current_match_id:match,round_number:1,updated_at:timestamp,tatami_status:'active'};
const base={competition_id:competition,tatami_number:1,match_id:match,round_number:1,red_score:4,blue_score:8,red_gam_jeom:1,blue_gam_jeom:0};
const parsed=(extra={})=>{const result=parsePssScorePayload({...base,...extra});assert.equal(result.ok,true);return result.value;};
function mock({sessions=[session],updated=[{id:'session-1'}],lookupError=null,insertError=null,syncError=null}={}){
  const calls=[];
  const client={from(table){const record={table,filters:[]};calls.push(record);const query={select(fields){record.fields=fields;return query;},eq(column,value){record.filters.push([column,value]);return query;},limit(value){record.limit=value;return Promise.resolve({data:sessions,error:lookupError});},insert(value){record.insert=value;return query;},single(){return Promise.resolve({data:insertError?null:{id:'feed-1'},error:insertError});},update(value){record.update=value;return query;},then(resolve){resolve({data:updated,error:syncError});}};return query;}};
  return {client,calls};
}
test('PSS rejects missing competition, incomplete scores and non-integers',()=>{
  for(const partial of [{competition_id:null},{competition_id:'not-a-uuid'},{tatami_number:0},{tatami_number:1.5},{red_score:undefined},{blue_gam_jeom:undefined},{red_score:-1},{blue_score:'NaN'},{red_gam_jeom:2147483648},{match_id:null},{match_id:'invalid'},{round_number:undefined},{round_number:0},{time_remaining_secs:'bad'},{is_active:'false'},{pss_source:'unknown'}]) assert.equal(parsePssScorePayload({...base,...partial}).ok,false);
  for(const invalid of [null,[],true,'text']) assert.equal(parsePssScorePayload(invalid).ok,false);
});
test('PSS normalizes numeric strings without retaining credential or unknown data',()=>{
  const p=parsed({blue_score:'8',api_key:'fake-credential',raw_payload:{secret:'fake-credential'},custom:'fake-credential'});
  assert.equal(p.blue_score,8);assert.doesNotMatch(JSON.stringify(p),/fake-credential|raw_payload|api_key/);
});
test('PSS only updates the unique target within the same competition and tatami',async()=>{
  const {client,calls}=mock();const result=await processPssFeed(client,parsed({api_key:'fake-credential',raw_payload:{key:'fake-credential'},time_remaining_secs:10}));
  assert.equal(result.body.synchronized,true);assert.deepEqual(calls[0].filters,[['competition_id',competition],['tatami_number',1]]);assert.equal(calls[0].limit,2);
  assert.deepEqual(calls[2].filters,[['id','session-1'],['competition_id',competition],['tatami_number',1],['current_match_id',match],['round_number',1],['updated_at',timestamp],['tatami_status','active']]);assert.equal(calls[2].update.time_remaining_secs,10);assert.doesNotMatch(JSON.stringify(calls),/fake-credential|api_key/);
});
test('PSS ambiguous and inaccessible sessions fail before writes',async()=>{
  for(const sessions of [[],[{id:'a'},{id:'b'}]]){const {client,calls}=mock({sessions});assert.equal((await processPssFeed(client,parsed())).status,409);assert.equal(calls.length,1);}
  const {client,calls}=mock({lookupError:{message:'private'}});const result=await processPssFeed(client,parsed());assert.equal(result.status,500);assert.equal(calls.length,1);assert.doesNotMatch(JSON.stringify(result),/private/);
});
test('PSS inactive feed never updates scoreboard',async()=>{const {client,calls}=mock();const result=await processPssFeed(client,parsed({is_active:false}));assert.equal(result.body.synchronized,false);assert.equal(calls.length,2);});
test('PSS partial propagation is explicit and internal messages stay private',async()=>{
  for(const options of [{updated:[]},{syncError:{message:'private'}},{updated:[{id:'a'},{id:'b'}]}]){const {client}=mock(options);const result=await processPssFeed(client,parsed());assert.equal(result.status,200);assert.equal(result.body.synchronized,false);assert.ok(result.body.warning);assert.doesNotMatch(JSON.stringify(result),/private/);}
  const {client,calls}=mock({insertError:{message:'private'}});const result=await processPssFeed(client,parsed());assert.equal(result.status,500);assert.equal(calls.length,2);assert.doesNotMatch(JSON.stringify(result),/private/);
});

test('PSS write handler retains explicit existing authorization before parsing or processing',()=>{
  const source=readFileSync(new URL('../../artifacts/api-server/src/legacy/routes/pss/webhook/route.ts',import.meta.url),'utf8');
  const post=source.slice(source.indexOf('async function POST'),source.indexOf('async function GET'));
  const guard=post.indexOf("await authorizePssScoreWrite(req)");
  assert.ok(guard>=0 && guard<post.indexOf('req.json()') && guard<post.indexOf('processPssFeed('));
  assert.match(post,/if \(!decision.authorized\) return decision.response;/);
  assert.match(post,/processPssFeed\(decision.client, parsed.value\)/);
});

test('active score requires explicit match and round; inactive feed can omit both',()=>{
  assert.equal(parsePssScorePayload({...base,match_id:undefined}).ok,false);
  assert.equal(parsePssScorePayload({...base,round_number:undefined}).ok,false);
  assert.equal(parsePssScorePayload({...base,is_active:false,match_id:undefined,round_number:undefined}).ok,true);
});
test('PSS rejects a different match, different round, missing match or missing version before insert',async()=>{
  for(const row of [{...session,current_match_id:otherMatch},{...session,round_number:2},{...session,current_match_id:null},{...session,updated_at:null}]){
    const {client,calls}=mock({sessions:[row]});
    const result=await processPssFeed(client,parsed());
    assert.equal(result.status,409);assert.equal(calls.length,1);
  }
});
test('PSS concurrent session change retains feed but never reports score propagated',async()=>{
  const {client,calls}=mock({updated:[]}); const result=await processPssFeed(client,parsed());
  assert.equal(result.body.synchronized,false);assert.equal(calls[1].insert.match_id,match);
  assert.deepEqual(calls[2].filters.slice(-4),[['current_match_id',match],['round_number',1],['updated_at',timestamp],['tatami_status','active']]);
});

test('active scoring never reopens a closed, paused, idle or unknown tatami',async()=>{
  for(const tatami_status of ['closed','break','idle',null,undefined,'unexpected']){
    const {client,calls}=mock({sessions:[{...session,tatami_status}]});
    const result=await processPssFeed(client,parsed());
    assert.equal(result.status,409);assert.equal(calls.length,1);
  }
});
test('legacy score version must be valid and strictly monotonic even with clock drift',async()=>{
  const bad=mock({sessions:[{...session,updated_at:'invalid'}]});
  assert.equal((await processPssFeed(bad.client,parsed())).status,409);
  assert.equal(bad.calls.length,1);
  const future='2099-01-01T00:00:00.123456Z';
  const next=mock({sessions:[{...session,updated_at:future}]});
  assert.equal((await processPssFeed(next.client,parsed())).body.synchronized,true);
  assert.ok(Date.parse(next.calls[2].update.updated_at)>Date.parse(future));
});
test('manual PSS must carry the exact version from its verified preview',async()=>{
  assert.equal(parsePssScorePayload({...base,pss_source:'manual'}).ok,false);
  assert.equal(parsePssScorePayload({...base,pss_source:'manual',expected_session_version:'bad'}).ok,false);
  const {client,calls}=mock();
  const result=await processPssFeed(client,parsed({pss_source:'manual',expected_session_version:'2026-01-01T00:00:00Z'}));
  assert.equal(result.status,409);assert.equal(calls.length,1);
  const next=mock();
  const accepted=await processPssFeed(next.client,parsed({pss_source:'manual',expected_session_version:timestamp}));
  assert.equal(accepted.body.synchronized,true);assert.equal(next.calls[1].insert.expected_session_version,undefined);
});

const eventId='50000000-0000-0000-0000-000000000001';
test('transactional PSS opt-in requires a stable UUID, active score and exact version',()=>{
  const v2={...base,event_id:eventId,expected_session_version:timestamp};
  assert.equal(parsePssScorePayload(v2).value.event_id,eventId);
  for(const patch of [{event_id:null},{event_id:'invalid'},{event_id:undefined},{expected_session_version:null},{is_active:false},{match_id:null},{round_number:undefined}])
    assert.equal(parsePssScorePayload({...v2,...patch}).ok,false);
  assert.equal('event_id' in parsed(),false);
});
test('transactional event uses exactly one RPC; replay never falls back to legacy writes',async()=>{
  const calls=[];
  const client={from(){assert.fail('Legacy write attempted');},rpc:async(name,args)=>{
    calls.push({name,args});
    return {data:{outcome:calls.length===1?'applied':'replayed',feed_id:eventId},error:null};
  }};
  const feed=parsed({event_id:eventId,expected_session_version:timestamp,api_key:'not-persisted',raw_payload:{secret:'not-persisted'}});
  const first=await processPssFeed(client,feed),second=await processPssFeed(client,feed);
  assert.equal(first.body.replayed,false);assert.equal(second.body.replayed,true);assert.equal(second.body.synchronized,true);
  assert.deepEqual(calls[0],calls[1]);assert.equal(calls[0].name,'tkd365_submit_pss_v2');
  assert.equal(calls[0].args.p_expected_version,timestamp);assert.equal(calls[0].args.p_event_id,eventId);
  assert.doesNotMatch(JSON.stringify(calls),/not-persisted|api_key|raw_payload/);
});
test('transactional denied/conflict/unavailable/malformed responses never report false success',async()=>{
  const feed=parsed({event_id:eventId,expected_session_version:timestamp});
  for(const [data,error,status] of [
    [{outcome:'denied'},null,403],[{outcome:'invalid'},null,400],[{outcome:'conflict'},null,409],
    [null,{code:'PGRST202',message:'private'},503],[{outcome:'applied',feed_id:'wrong'},null,503],
    [{outcome:'unexpected'},null,503],
  ]){
    const result=await processPssFeed({from(){assert.fail('Legacy fallback');},rpc:async()=>({data,error})},feed);
    assert.equal(result.status,status);assert.notEqual(result.body.synchronized,true);assert.doesNotMatch(JSON.stringify(result),/private/);
  }
});
test('the RPC proposal keeps invoker RLS and is only loaded by the synthetic fixture',()=>{
  const proposal=readFileSync(new URL('../../docs/sql/phase12-pss-atomic-proposal.sql',import.meta.url),'utf8');
  const fixture=readFileSync(new URL('../security/pss-atomic-fixture.sql',import.meta.url),'utf8');
  assert.match(proposal,/SECURITY INVOKER SET search_path TO ''/);
  assert.doesNotMatch(proposal,/SECURITY DEFINER|GRANT (?:SELECT|INSERT|UPDATE|DELETE)/i);
  assert.match(proposal,/FOR UPDATE/);assert.match(proposal,/ON CONFLICT \(id\) DO NOTHING/);
  assert.match(proposal,/EXCEPTION WHEN SQLSTATE 'P1201'/);
  assert.match(fixture,/PSS_ATOMIC_FIXTURE_PASSED/);
});
