import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {readFileSync} from 'node:fs';
import {readCatalog} from '../schema/source-catalog.mjs';
import {extensionManifest,buildBusinessStructure} from '../schema/phase36-build.mjs';
import {compareContracts} from '../schema/phase36-contracts.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url));
const revision=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
const c=readCatalog(root,revision),m=extensionManifest();
test('reviewed structural extension doubles the table coverage and does not replay historical DO or DML',async()=>{
 const b=await buildBusinessStructure(await c,await m);
 assert.equal(b.addedTables,31);assert.equal(b.tableNames.length,62);assert.equal(b.enumCount,39);
 assert.equal(b.extensionEntries,162);assert.equal(b.extractedEnums,6);
 for(const table of ['tatami_sessions','pss_data_feeds','athlete_weigh_ins','competition_workflow_states','competition_final_results','poomsae_judge_scores','casse_judge_scores','match_referee_assignments'])assert.ok(b.tableNames.includes('public.'+table));
 assert.doesNotMatch(b.sql,/^\s*(?:DO\s+\$|INSERT INTO|CREATE POLICY)/mi);
});
test('enum extracted from reviewed opaque source cannot introduce another value or statement',async()=>{
 const catalog=await c,manifest=await m,bad=structuredClone(manifest);bad.types[0].sql=bad.types[0].sql.replace("'pending'","'unexpected'");
 await assert.rejects(buildBusinessStructure(catalog,bad),/Enum declaration denied/);
 const duplicate=structuredClone(manifest);duplicate.types.push(duplicate.types[0]);
 await assert.rejects(buildBusinessStructure(catalog,duplicate),/Enum provenance denied/);
});
test('structural manifest cannot silently replace or add unreviewed statements',async()=>{
 const catalog=await c,manifest=await m,bad=structuredClone(manifest);bad.entries[0].sha256='a'.repeat(64);
 await assert.rejects(buildBusinessStructure(catalog,bad),/Unapproved/);
});
test('static contract comparison retains missing objects and columns rather than declaring compatibility',()=>{
 const sites=[{kind:'table',name:'scores',columns:['id','score'],file:'web.ts',line:1},{kind:'table',name:'scores',columns:['id','missing'],file:'api.ts',line:2},{kind:'rpc',name:'not_rebuilt',columns:[],file:'api.ts',line:3}];
 const r=compareContracts({sites,unresolved:{dynamicObject:1}},{tables:{scores:['id','score']},rpcs:[]});
 assert.equal(r.matchingSites,1);assert.equal(r.partialSites,1);assert.equal(r.missingColumns[0].name,'scores.missing');
 assert.equal(r.missingObjects[0].name,'rpc:not_rebuilt');assert.equal(r.unresolved.dynamicObject,1);
});
test('RPC preserves current signature and invoker identity, supports actual enum type',()=>{
 const s=readFileSync(new URL('../../docs/sql/phase12-pss-atomic-proposal.sql',import.meta.url),'utf8');
 assert.match(s,/v_source public\.pss_data_feeds\.pss_source%TYPE/);assert.match(s,/v_source := p_source/);
 assert.match(s,/p_match_id,p_round_number,v_source/);assert.match(s,/SECURITY INVOKER SET search_path TO ''/);
});
test('scope remains local, no legacy policies restored, no public role change or unguarded score writes',()=>{
 const s=readFileSync(new URL('../schema/phase36-authorization.sql',import.meta.url),'utf8');
 assert.match(s,/p\.club_id=p_club::text/);assert.match(s,/a\.referee_user_id=p\.id/);assert.match(s,/w\.phase='scoring'/);
 assert.match(s,/SECURITY DEFINER SET search_path=''/);assert.match(s,/REVOKE ALL ON ALL FUNCTIONS IN SCHEMA tkd36_private/);
 assert.doesNotMatch(s,/GRANT\s+(?:ALL|UPDATE\s*\([^)]*is_super_admin)/i);
 assert.match(s,/publish_status='published' AND tkd36_private\.officially_published/);
});
