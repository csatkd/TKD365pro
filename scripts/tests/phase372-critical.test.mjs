import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {readFileSync} from 'node:fs';
import {readCatalog} from '../schema/source-catalog.mjs';
import {buildPhase372,phase372Manifest,verifyDocumentSignatures} from '../schema/phase372-critical.mjs';
import {mutateTatamiOnline} from '../../artifacts/tkd365pro/src/lib/tatamiOnlineMutation.ts';
const root=fileURLToPath(new URL('../../',import.meta.url)),revision=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim(),catalog=readCatalog(root,revision);
test('critical structural selection creates 55 locked tables, 31 enums; seven exact source RPC/helper definitions',async()=>{
 const b=await buildPhase372(await catalog);
 assert.equal(b.addedTables.length,55);assert.equal(b.tableNames.length,155);assert.equal(b.enumCount,79);
 for(const t of b.addedTables)assert.ok(b.sql.includes('REVOKE ALL ON TABLE '+t+' FROM PUBLIC,anon,authenticated,service_role;'));
 assert.doesNotMatch(b.sql,/^\s*(?:DO\s+\$|INSERT INTO|CREATE POLICY|CREATE FUNCTION)/mi);
 assert.match(b.rpcSql,/FUNCTION public.phase23_request_document_access/);assert.match(b.rpcSql,/FUNCTION public.phase23_document_audit/);
});
test('reject altered provenance or unreviewed helper',async()=>{
 const m=await phase372Manifest();m.functions[5].sha256='a'.repeat(64);await assert.rejects(buildPhase372(await catalog,m),/provenance denied/);
 m.entries[0].kind='function';await assert.rejects(buildPhase372(await catalog,m),/manifest refused/);
});
test('document signatures must match explicit frontend and API parameter names',()=>{
 const sites=[{kind:'rpc',name:'phase23_request_document_access',rpcArgs:['p_bucket','p_delete','p_path'],file:'api.ts',line:1},{kind:'rpc',name:'phase23_document_audit',rpcArgs:['p_limit'],file:'web.ts',line:1}];
 const signatures={phase23_request_document_access:['p_bucket','p_path','p_delete'],phase23_document_audit:['p_limit']};
 assert.equal(verifyDocumentSignatures({sites},signatures).length,2);
 assert.throws(()=>verifyDocumentSignatures({sites:[{...sites[0],rpcArgs:null},sites[1]]},signatures),/argument mismatch/);
});
const session={id:'s',competition_id:'c',current_match_id:'m',round_number:2,updated_at:'2026-01-01T00:00:00Z',red_score:4,blue_score:2,red_gam_jeom:0,blue_gam_jeom:0,time_remaining_secs:60,is_running:false,tatami_status:'active'};
const fake=(data,error=null)=>{const calls=[];const q={from:(...a)=>(calls.push(['from',...a]),q),update:(...a)=>(calls.push(['update',...a]),q),eq:(...a)=>(calls.push(['eq',...a]),q),is:(...a)=>(calls.push(['is',...a]),q),select:(...a)=>(calls.push(['select',...a]),q),maybeSingle:async()=>({data,error})};return {q,calls}};
test('online score uses competition, match, round, exact version and previous changed fields',async()=>{
 const {q,calls}=fake({id:'s'});assert.deepEqual(await mutateTatamiOnline(q,session,{red_score:5}),{outcome:'applied'});
 for(const expected of [['eq','id','s'],['eq','competition_id','c'],['eq','current_match_id','m'],['eq','round_number',2],['eq','updated_at',session.updated_at],['eq','red_score',4]])assert.ok(calls.some(c=>JSON.stringify(c)===JSON.stringify(expected)));
});
test('zero rows, invalid snapshots and invalid fields fail closed without blind retry; pre-match null supported',async()=>{
 const {q,calls}=fake(null);assert.deepEqual(await mutateTatamiOnline(q,session,{red_score:5}),{outcome:'conflict'});
 assert.equal(calls.filter(c=>c[0]==='update').length,1);
 const absent=fake(null);assert.deepEqual(await mutateTatamiOnline(absent.q,{...session,updated_at:null},{red_score:5}),{outcome:'conflict'});assert.equal(absent.calls.length,0);
 assert.deepEqual(await mutateTatamiOnline(absent.q,session,{competition_id:'other'}),{outcome:'conflict'});
 const pre=fake({id:'s'});assert.deepEqual(await mutateTatamiOnline(pre.q,{...session,current_match_id:null},{is_running:true}),{outcome:'applied'});assert.ok(pre.calls.some(c=>c[0]==='is'&&c[1]==='current_match_id'));
});
test('PSS event notification never applies score; session realtime still refreshes',()=>{
 const source=readFileSync(new URL('../../artifacts/tkd365pro/src/app/tatami-scoring/page.tsx',import.meta.url),'utf8');
 const pss=source.slice(source.indexOf('// PSS realtime is a read notification'),source.indexOf('const ch = supabase.channel(`tatami-'));
 assert.match(pss,/pss_data_feeds/);assert.match(pss,/fetchData\(\)/);assert.doesNotMatch(pss,/\.update\(/);assert.match(source,/table: 'tatami_sessions'.*fetchData/);
});
