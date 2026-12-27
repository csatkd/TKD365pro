import test from 'node:test';
import assert from 'node:assert/strict';
import { literalReferences,coverage,verifyConsumerAnchors } from '../release/schema-consumer-inventory.mjs';

test('literal consumer scan distinguishes relations, RPC and storage; skips obvious non-database calls',()=>{
  const refs=literalReferences("supabase.from('public.competitions'); db.from(\"athletes\"); supabase.rpc('submit_score',{}); supabase.storage.from('photos'); Array.from('ignored'); Buffer.from('ignored'); x.from(dynamic);");
  assert.deepEqual(refs,[
    {kind:'relation',name:'athletes'},{kind:'relation',name:'competitions'},
    {kind:'rpc',name:'submit_score'},{kind:'storage',name:'photos'},
  ]);
});
test('coverage reports reconstructed, historical-only, unidentified and unassessed references separately',()=>{
  const p='artifacts/tkd365pro/src/a.ts';
  const report=coverage([{path:p,content:"db.from('competitions');db.from('legacy');db.from('missing');db.rpc('fn');db.storage.from('club-photos');db.from('competitions');db.from('legacy_view');"}],
    new Set(['competitions']),new Set(['competitions','legacy']),new Set(['legacy_view']));
  assert.deepEqual(report.summary,{files:1,relationCandidates:4,fixtureCandidates:1,historicalOnly:1,historicalViewOnly:1,definitionsNotFound:1,rpcCandidates:1,storageCandidates:1});
  assert.deepEqual(report.entries.find(x=>x.name==='competitions').paths,[p]);
  assert.equal(report.entries.find(x=>x.name==='missing').status,'definition-not-found-in-inventoried-sql');
  assert.equal(report.entries.find(x=>x.name==='fn').status,'not-assessed');
  assert.equal(report.entries.find(x=>x.name==='legacy_view').status,'historical-view-only');
  assert.equal(report.entries.find(x=>x.name==='club-photos').kind,'storage');
});
test('consumer anchors require reviewed changes when an identified consumer disappears',()=>{
  const path='artifacts/tkd365pro/src/app/a.tsx';
  const report=coverage([{path,content:"db.from('target');"}],new Set(),new Set());
  assert.doesNotThrow(()=>verifyConsumerAnchors(report,[{path,relations:['target']}]));
  assert.throws(()=>verifyConsumerAnchors(report,[{path,relations:['other']}]),/Consumer anchor changed/);
  assert.throws(()=>verifyConsumerAnchors(report,[{path:'secret.txt',relations:[]}]),/Invalid consumer anchor path/);
});
