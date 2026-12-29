import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {readFileSync} from 'node:fs';
import {readCatalog} from '../schema/source-catalog.mjs';
import {buildPhase373,phase373Manifest} from '../schema/phase373-scoring.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url));
const catalog=readCatalog(root,execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim());
test('Phase373 reconstructs proven structures, never historical policies or data',async()=>{
 const b=await buildPhase373(await catalog);
 assert.equal(b.tableNames.length,156); assert.equal(b.enumCount,82); assert.equal(b.views.length,3);
 assert.doesNotMatch(b.sql,/^\s*(?:DO\s+\$|INSERT INTO|CREATE POLICY|GRANT)/mi);
 for(const v of b.views){assert.ok(b.sql.includes('ALTER VIEW '+v+' SET (security_invoker=true)'));assert.ok(b.sql.includes('REVOKE ALL ON '+v+' FROM PUBLIC,anon,authenticated,service_role'));}
 assert.match(b.sql,/CREATE TYPE public.tied_match_phase/);
});
test('Phase373 refuses modified sources, wrong view or opaque block',async()=>{
 for(const key of ['entries','types','views','functions']){
  const m=await phase373Manifest();m[key][0].sha256='0'.repeat(64);
  await assert.rejects(buildPhase373(await catalog,m),/denied|changed statement/);
 }
});
test('Casse validates each numeric field in the recordset before writing and requires a confirmed discipline assignment',async()=>{
 const b=await buildPhase373(await catalog),f=b.rpcSql.slice(b.rpcSql.indexOf('FUNCTION public.save_casse_round_scores'),b.rpcSql.indexOf('FUNCTION public.can_manage_poomsae'));
 const validate=f.slice(f.indexOf('OR EXISTS (\n    SELECT 1\n    FROM jsonb_to_recordset'),f.indexOf('DELETE FROM public.casse_judge_scores'));
 for(const field of ['score_technique','score_presentation','technique_power','technique_execution','technique_speed','board_difficulty_score','deductions']){
  assert.match(validate,new RegExp(field+' numeric'));assert.match(validate,new RegExp('entry\\.'+field+' IS NULL OR entry\\.'+field+' NOT BETWEEN'));
 }
 assert.match(f,/assignment\.competition_id = p_competition_id/);assert.match(f,/assignment\.discipline = 'casse'/);assert.match(f,/assignment\.assignment_status::text = 'confirmed'/);
 assert.match(f,/p_finalize IS NULL/);assert.match(f,/p_round_number IS NULL/);
});
test('Poomsae scope is checked by primary RPC and legacy overload delegates to it',async()=>{
 const b=await buildPhase373(await catalog);assert.match(b.rpcSql,/competition\.created_by = profile\.id/); assert.match(b.rpcSql,/profile\.is_independent_organizer IS NOT TRUE/);
 assert.match(b.rpcSql,/RETURN public\.save_poomsae_judge_panel\(/);
 const web=readFileSync(new URL('../../artifacts/tkd365pro/src/app/staff-casse-scoring/page.tsx',import.meta.url),'utf8');
 for(const field of ['score_technique','score_presentation','technique_power','technique_execution','technique_speed','board_difficulty_score','deductions'])assert.match(web,new RegExp(field+': entry\\.'+field));
});
