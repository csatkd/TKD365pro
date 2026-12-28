import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {readFileSync} from 'node:fs';
import {readCatalog} from '../schema/source-catalog.mjs';
import {buildPhase37,phase37Manifest,reconcileContracts,verifyPssContract} from '../schema/phase37-reconciliation.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url));
const revision=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
const catalog=readCatalog(root,revision);
test('reviewed delta builds 38 new deny-by-default relations, 9 enums, no replay of historical data',async()=>{
 const b=await buildPhase37(await catalog);
 assert.equal(b.addedTables.length,38);assert.equal(b.tableNames.length,100);assert.equal(b.enumCount,48);
 for(const t of b.addedTables)assert.ok(b.sql.includes('REVOKE ALL ON TABLE '+t+' FROM PUBLIC,anon,authenticated,service_role;'));
 assert.doesNotMatch(b.sql,/^\s*(?:DO\s+\$|INSERT INTO|CREATE POLICY|CREATE FUNCTION)/mi);
});
test('manifest tampering and unreviewed executable statements fail closed',async()=>{
 const m=await phase37Manifest();m.entries[0].sha256='0'.repeat(64);
 await assert.rejects(buildPhase37(await catalog,m),/Unapproved/);
 m.entries[0].kind='function';await assert.rejects(buildPhase37(await catalog,m),/manifest refused/);
});
test('every original object and column gap stays in ledger; newly visible column gaps are separate',()=>{
 const site=(name,columns)=>({kind:'table',name,columns,file:'artifacts/api-server/src/example.ts',line:1});
 const contracts={sites:[site('scores',['old','new']),site('registrations',['unknown']),site('unknown',['id'])],unresolved:{dynamicObject:1}};
 const before={tables:{scores:['old']},rpcs:[]},after={tables:{scores:['old','new'],registrations:['id']},rpcs:[]};
 const ledger=reconcileContracts(contracts,before,after,{statements:new Map()});
 assert.equal(ledger.objects.length,2);assert.equal(ledger.resolvedObjects,1);
 assert.equal(ledger.resolvedOriginalColumns,1);assert.equal(ledger.newlyVisibleColumns[0].name,'registrations.unknown');
 assert.equal(ledger.objects.find(o=>o.name==='table:unknown').disposition,'no-indexed-definition');assert.equal(ledger.publication,'blocked');
});
test('PSS named argument drift or spread arguments block verification; direct writes are listed, not hidden',()=>{
 const site={kind:'rpc',name:'tkd365_submit_pss_v2',file:'api.ts',line:1,rpcArgs:['p_a','p_b']};
 const direct={kind:'table',name:'tatami_sessions',file:'web.ts',line:2,operations:['update']};
 assert.equal(verifyPssContract({sites:[site,direct]},['p_b','p_a']).legacyMutations.length,1);
 assert.throws(()=>verifyPssContract({sites:[site]},['p_a']),/argument mismatch/);
 assert.throws(()=>verifyPssContract({sites:[{...site,rpcArgs:null}]},['p_a','p_b']),/argument mismatch/);
});
test('executor is scoped, non-login and cannot be bypassed by direct score writes',()=>{
 const sql=readFileSync(new URL('../schema/phase37-pss-authorization.sql',import.meta.url),'utf8');
 assert.match(sql,/NOLOGIN NOINHERIT NOBYPASSRLS/);assert.match(sql,/REVOKE UPDATE\([^)]*red_score[^)]*\) ON public.tatami_sessions FROM authenticated/);
 assert.match(sql,/REVOKE INSERT ON public.pss_data_feeds FROM authenticated/);
 assert.match(sql,/phase36_tatami_write ON public.tatami_sessions TO tkd37_pss_executor/);
 assert.doesNotMatch(sql,/GRANT\s+tkd37_pss_executor\s+TO/i);
});
