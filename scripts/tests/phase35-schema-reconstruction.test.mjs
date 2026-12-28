import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {splitSql,describeStatement,readCatalog} from '../schema/source-catalog.mjs';
import {baselineManifest,buildBaseline} from '../schema/baseline.mjs';
import {sha256} from '../release/candidate-sql-inventory.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url));
const revision=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
const catalogPromise=readCatalog(root,revision);
const manifestPromise=baselineManifest();

test('scanner never splits quoted strings, nested comments or dollar bodies',()=>{
 const source="-- ignored;\n/* outer /* nested; */ ok */ CREATE TABLE public.a(id text DEFAULT 'secret;value', x text DEFAULT E'it\\\'s;');\nDO $body$ BEGIN PERFORM 'secret;'; END $body$;\nCREATE TABLE public.b(id int REFERENCES public.a);";
 const split=splitSql(source);assert.equal(split.length,3);
 const items=split.map(describeStatement);
 assert.equal(items[0].line,2);assert.equal(items[1].kind,'opaque-do');assert.deepEqual(items[2].dependencies,['public.a']);
 assert.doesNotMatch(JSON.stringify(items),/secret/);
});
test('unsupported or unterminated SQL refuses to infer a safe boundary',()=>{
 for(const sql of ["SELECT 'unterminated;","DO $$ BEGIN;","/* unfinished","SELECT 1","\\i external.sql\n"])assert.throws(()=>splitSql(sql));
});
test('catalog flags unconditionally permissive clauses and function risk without exporting SQL or literals',()=>{
 const items=splitSql('CREATE POLICY "allow_all" ON public.a FOR ALL USING (true); CREATE FUNCTION public.f() RETURNS text SECURITY DEFINER LANGUAGE sql AS $$ SELECT \'fixture-sensitive\' $$;').map(describeStatement);
 assert.deepEqual(items[0].warnings,['unconditional-policy-clause']);assert.equal(items[0].object,'public.a:allow_all');
 assert.deepEqual(items[1].warnings,['security-definer-review']);assert.doesNotMatch(JSON.stringify(items),/fixture-sensitive/);
});
test('index namespace follows its table schema; dependencies are lexical only',()=>{
 const a=describeStatement(splitSql('CREATE INDEX idx ON tkd23_private.audit(id);')[0]);
 assert.equal(a.object,'tkd23_private.idx');assert.deepEqual(a.dependencies,['tkd23_private.audit']);
});
test('committed catalog covers both source groups and distinguishes candidate duplicates, unresolved relations and opaque SQL',async()=>{
 const {report}=await catalogPromise;
 assert.ok(report.summary.files>=330);assert.equal(report.summary.files,report.summary.indexedFiles+report.summary.quarantinedFiles);
 assert.ok(report.summary.statements>6000&&report.summary.repeatedDefinitions>100&&report.summary.dependencyGaps>0);
 assert.ok(report.summary.counts['opaque-do']>0&&report.summary.counts['data-or-cte']>0);
 assert.ok(report.files.every(f=>!Object.hasOwn(f,'sql')&&(f.statements??[]).every(s=>!Object.hasOwn(s,'sql')&&!Object.hasOwn(s,'masked'))));
 assert.equal(report.publication,'blocked');
});
test('reviewed baseline resolves dependencies with exact source hashes and contains no inherited policy or data statements',async()=>{
 const c=await catalogPromise,m=await manifestPromise,b=buildBaseline(c,m);
 assert.equal(b.counts.table,31);assert.equal(b.entries.length,160);assert.equal(b.counts.function,1);assert.equal(b.counts.trigger,6);
 for(const name of ['public.user_profiles','public.athletes','public.club_registration_documents','public.public_registrations','public.event_registrations','tkd23_private.document_audit','tkd23_private.document_inspections','tkd23_private.document_removals'])assert.ok(b.tableNames.includes(name));
 assert.ok(b.entries.every(e=>['table','type','index','alter-table','function','trigger'].includes(e.kind)));
 const statements=splitSql(b.sql).map(s=>s.masked);
 assert.ok(!statements.some(s=>/^(?:INSERT|DELETE|UPDATE|DO|DROP|CREATE POLICY|GRANT)\b/i.test(s)));
 assert.equal(statements.filter(s=>/ENABLE ROW LEVEL SECURITY/i.test(s)).length,31);
});
test('changed source, duplicate statement, reordered dependencies and unapproved executable SQL are rejected',async()=>{
 const c=await catalogPromise,m=await manifestPromise;
 const changed=structuredClone(m);changed.entries[0].sha256='a'.repeat(64);assert.throws(()=>buildBaseline(c,changed));
 const duplicate=structuredClone(m);duplicate.entries.push(duplicate.entries[0]);assert.throws(()=>buildBaseline(c,duplicate));
 const reordered=structuredClone(m);const at=reordered.entries.findIndex(s=>s.object==='public.clubs'&&s.kind==='table');reordered.entries.unshift(reordered.entries.splice(at,1)[0]);assert.throws(()=>buildBaseline(c,reordered),/dependency/);
 const malicious=structuredClone(m),entry=malicious.entries[0],sql='DO $$ BEGIN NULL; END $$;';entry.sha256=sha256(sql);entry.kind='opaque-do';
 const fake={...c,statements:new Map(c.statements)};fake.statements.set(entry.path+':'+entry.sha256,{...entry,sql,variant:'unspecified',dependencies:[]});
 assert.throws(()=>buildBaseline(fake,malicious));
});
