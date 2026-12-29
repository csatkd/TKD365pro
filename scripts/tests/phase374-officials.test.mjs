import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {readFileSync} from 'node:fs';
import {readCatalog} from '../schema/source-catalog.mjs';
import {buildPhase374,phase374Manifest} from '../schema/phase374-officials.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url));
const catalog=readCatalog(root,execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim());
test('Phase374 reconstructs two grade tables, seven individually proven columns and five real functions',async()=>{
 const b=await buildPhase374(await catalog);assert.equal(b.tableNames.length,158);assert.equal(b.enumCount,83);assert.equal(b.extracted,7);
 assert.doesNotMatch(b.sql,/^\s*(?:DO\s+\$|INSERT INTO|CREATE POLICY|GRANT)/mi);
 for(const t of b.addedTables)assert.ok(b.sql.includes('REVOKE ALL ON TABLE '+t+' FROM PUBLIC,anon,authenticated,service_role;'));
});
test('Phase374 refuses modified statements and tampered opaque SQL extraction',async()=>{
 for(const key of ['entries','functions','extracts']){const m=await phase374Manifest();m[key][0].sha256='0'.repeat(64);await assert.rejects(buildPhase374(await catalog,m),/denied|changed statement/);}
 const m=await phase374Manifest();m.extracts[0].sql+=' DELETE FROM public.competition_brackets;';await assert.rejects(buildPhase374(await catalog,m),/extraction denied/);
});
test('restrictive policies cap legacy grants; response trigger validates old and new rows and manager scope',()=>{
 const s=readFileSync(new URL('../../supabase/fixes/20261228_phase374_official_assignment_scope.sql',import.meta.url),'utf8');
 assert.equal((s.match(/AS RESTRICTIVE FOR/g)||[]).length,8);
 assert.match(s,/p\.role::text='ligue' AND c\.created_by=p\.id/);
 assert.match(s,/to_jsonb\(NEW\)-ARRAY\['assignment_status','confirmed_at','updated_at'\]/);
 assert.match(s,/OLD\.assignment_status::text IS DISTINCT FROM 'pending'/);
 assert.match(s,/NEW\.assigned_by:=auth\.uid\(\)/);
 assert.match(s,/NEW\.assignment_status:='pending'; NEW\.confirmed_at:=NULL/);
});
test('grade and cancellation RPCs check scope and protect the internal aggregate',async()=>{
 const b=await buildPhase374(await catalog);
 assert.match(b.rpcSql,/e\.created_by=p\.id/);
 assert.match(b.rpcSql,/v_technique IS NULL OR v_presentation IS NULL OR v_difficulty IS NULL/);
 assert.match(b.rpcSql,/v_deduction_value IS NULL/);
 assert.match(b.rpcSql,/member_id = v_member_id AND user_id = v_user_id AND club_id = v_event.club_id/);
 assert.match(b.rpcSql,/r\.user_id = auth\.uid\(\)\s+AND r\.club_id = e\.club_id/);
});
test('referee response handles a concurrent or denied update without claiming success',()=>{
 const web=readFileSync(new URL('../../artifacts/tkd365pro/src/app/referee-competition-hub/page.tsx',import.meta.url),'utf8');
 const f=web.slice(web.indexOf('const handleAssignmentStatus'),web.indexOf('const handleSaveScore'));
 assert.match(f,/\.eq\('assignment_status', 'pending'\)\.select\('id'\)\.maybeSingle\(\)/);
 assert.match(f,/if \(error \|\| !data\)/);
});
