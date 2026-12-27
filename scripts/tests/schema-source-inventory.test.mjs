import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { classifySql, inventory, verifyLock, SOURCE_DIRS } from '../release/schema-source-inventory.mjs';

test('inventory masks comments and literals, including nested comments and escaped quotes',()=>{
  const r=classifySql("/* DROP TABLE a; /* DELETE FROM b */ */ -- TRUNCATE c\nSELECT 'INSERT INTO x', E'escaped\\\' GRANT'; CREATE TABLE IF NOT EXISTS public.good (id uuid);");
  assert.deepEqual(r.tables,['public.good']);
  assert.deepEqual(r.markers,[]);
});
test('procedural bodies are inventoried without emitting literal values',()=>{
  const r=classifySql("DO $x$ BEGIN CREATE TYPE public.approval_status AS ENUM ('private_a'); EXECUTE 'DROP TABLE x'; END $x$; CREATE TYPE public.approval_status AS ENUM ('private_b');");
  assert.deepEqual(r.enums.map(x=>[x.name,x.signatures.length]),[['public.approval_status',2]]);
  assert.ok(r.markers.includes('procedural'));
  assert.ok(r.markers.includes('quotedOrOpaqueBody'));
  assert.doesNotMatch(JSON.stringify(r),/private_[ab]/);
});
test('privilege changes and destructive statements are flagged rather than executed',()=>{
  const r=classifySql('DROP TABLE public.x; DELETE FROM public.y; GRANT SELECT ON public.x TO anon; CREATE FUNCTION x() RETURNS void SECURITY DEFINER LANGUAGE sql AS $$ SELECT 1; $$;');
  for(const flag of ['destructive','privileges','privilegedCode','procedural'])assert.ok(r.markers.includes(flag));
});
function tempFixture(fn){
  const root=mkdtempSync(join(tmpdir(),'tkd365-inventory-'));
  try{
    for(const dir of SOURCE_DIRS)mkdirSync(join(root,dir),{recursive:true});
    return fn(root);
  }finally{rmSync(root,{recursive:true,force:true});}
}
test('lock is deterministic and detects even comment-only content changes',()=>tempFixture(root=>{
  const a=join(root,SOURCE_DIRS[0],'a.sql'), b=join(root,SOURCE_DIRS[1],'b.sql');
  writeFileSync(b,"CREATE TYPE public.a AS ENUM ('b');");
  writeFileSync(a,"CREATE TYPE public.a AS ENUM ('a');");
  const first=inventory(root);
  assert.deepEqual(first.summary.incompatibleEnumCandidates,['public.a']);
  assert.equal(first.summary.files,2);
  assert.doesNotThrow(()=>verifyLock(inventory(root).lock,first.lock));
  writeFileSync(a,"-- change\nCREATE TYPE public.a AS ENUM ('a');");
  assert.throws(()=>verifyLock(inventory(root).lock,first.lock),/inventory changed/);
}));
test('symlinks to files and source directories are refused',()=>tempFixture(root=>{
  const a=join(root,SOURCE_DIRS[0],'a.sql');
  writeFileSync(a,'SELECT 1;');
  symlinkSync(a,join(root,SOURCE_DIRS[1],'b.sql'));
  assert.throws(()=>inventory(root),/regular SQL file/);
  rmSync(join(root,SOURCE_DIRS[1]),{recursive:true});
  symlinkSync(join(root,SOURCE_DIRS[0]),join(root,SOURCE_DIRS[1]),'dir');
  assert.throws(()=>inventory(root),/real directory/);
}));

test('view definitions are inventoried separately from tables and masked literals',()=>{
  const r=classifySql("CREATE OR REPLACE VIEW public.a AS SELECT 1; CREATE MATERIALIZED VIEW IF NOT EXISTS public.b AS SELECT 2; SELECT 'CREATE VIEW public.fake AS SELECT 3';");
  assert.deepEqual(r.tables,[]);
  assert.deepEqual(r.views,['public.a','public.b']);
});
