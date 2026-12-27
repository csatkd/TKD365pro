import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { parsePssScorePayload, processPssFeed } from '../../artifacts/api-server/src/legacy/routes/pss/webhook/payload.ts';
const competition='12345678-1234-4234-9234-123456789012';
const base={competition_id:competition,tatami_number:1,red_score:4,blue_score:8,red_gam_jeom:1,blue_gam_jeom:0};
const parsed=(extra={})=>{const result=parsePssScorePayload({...base,...extra});assert.equal(result.ok,true);return result.value;};
function mock({sessions=[{id:'session-1'}],updated=[{id:'session-1'}],lookupError=null,insertError=null,syncError=null}={}){
  const calls=[];
  const client={from(table){const record={table,filters:[]};calls.push(record);const query={select(fields){record.fields=fields;return query;},eq(column,value){record.filters.push([column,value]);return query;},limit(value){record.limit=value;return Promise.resolve({data:sessions,error:lookupError});},insert(value){record.insert=value;return query;},single(){return Promise.resolve({data:insertError?null:{id:'feed-1'},error:insertError});},update(value){record.update=value;return query;},then(resolve){resolve({data:updated,error:syncError});}};return query;}};
  return {client,calls};
}
test('PSS rejects missing competition, incomplete scores and non-integers',()=>{
  for(const partial of [{competition_id:null},{competition_id:'not-a-uuid'},{tatami_number:0},{tatami_number:1.5},{red_score:undefined},{blue_gam_jeom:undefined},{red_score:-1},{blue_score:'NaN'},{red_gam_jeom:2147483648},{round_number:0},{time_remaining_secs:'bad'},{is_active:'false'},{pss_source:'unknown'}]) assert.equal(parsePssScorePayload({...base,...partial}).ok,false);
  for(const invalid of [null,[],true,'text']) assert.equal(parsePssScorePayload(invalid).ok,false);
});
test('PSS normalizes numeric strings without retaining credential or unknown data',()=>{
  const p=parsed({blue_score:'8',api_key:'fake-credential',raw_payload:{secret:'fake-credential'},custom:'fake-credential'});
  assert.equal(p.blue_score,8);assert.doesNotMatch(JSON.stringify(p),/fake-credential|raw_payload|api_key/);
});
test('PSS only updates the unique target within the same competition and tatami',async()=>{
  const {client,calls}=mock();const result=await processPssFeed(client,parsed({api_key:'fake-credential',raw_payload:{key:'fake-credential'},time_remaining_secs:10}));
  assert.equal(result.body.synchronized,true);assert.deepEqual(calls[0].filters,[['competition_id',competition],['tatami_number',1]]);assert.equal(calls[0].limit,2);
  assert.deepEqual(calls[2].filters,[['id','session-1'],['competition_id',competition],['tatami_number',1]]);assert.equal(calls[2].update.time_remaining_secs,10);assert.doesNotMatch(JSON.stringify(calls),/fake-credential|api_key/);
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
  const guard=post.indexOf("await enforceRoutePolicy(req, 'pss_webhook')");
  assert.ok(guard>=0 && guard<post.indexOf('req.json()') && guard<post.indexOf('processPssFeed('));
  assert.match(post,/if \(denied\) return denied;/);
});
