import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyServiceSql } from '../release/schema-source-inventory.mjs';
import { serviceCoverage } from '../release/schema-service-inventory.mjs';
test('service declarations distinguish routine names, security clauses and execute markers',()=>{
 const sql=`-- CREATE FUNCTION public.ignored()
 CREATE OR REPLACE FUNCTION public.safe() RETURNS int SECURITY INVOKER LANGUAGE sql AS $$ SELECT 1 $$;
 CREATE FUNCTION public.privileged() RETURNS int LANGUAGE sql SECURITY DEFINER AS $$ SELECT 1 $$;
 REVOKE EXECUTE ON FUNCTION public.privileged() FROM PUBLIC;
 GRANT EXECUTE ON FUNCTION public.safe() TO authenticated;
 SELECT 'CREATE FUNCTION public.ignored()';`;
 const report=classifyServiceSql(sql,[]);
 assert.deepEqual(report.routines,[
  {name:'public.privileged',markers:['declaration-candidate','declared-security-definer','revoke-execute-candidate']},
  {name:'public.safe',markers:['declaration-candidate','declared-security-invoker','grant-execute-candidate']}
 ]);
});
test('bucket evidence does not emit unknown literals or comments',()=>{
 const sql=`-- INSERT INTO storage.buckets VALUES ('missing');
 INSERT INTO storage.buckets (id,name) VALUES ('docs','docs'),('unknown-secret','unknown-secret');
 CREATE POLICY access ON storage.objects FOR SELECT USING(bucket_id='docs');
 SELECT 'missing';`;
 const report=classifyServiceSql(sql,['docs','missing']);
 assert.deepEqual(report.buckets,[{name:'docs',markers:['bucket-insert-candidate','storage-policy-literal-candidate']}]);
 assert.doesNotMatch(JSON.stringify(report),/unknown-secret|missing/);
});
test('historical definitions, proposal-only and unresolved are kept separate',()=>{
 const consumers={entries:['historical','proposal','missing'].map(name=>({kind:'rpc',name,paths:['client.ts']})).concat([{kind:'storage',name:'docs',paths:['client.ts']}])};
 const result=serviceCoverage(consumers,[{path:'history.sql',content:'CREATE FUNCTION historical() RETURNS int LANGUAGE sql AS $$ SELECT 1 $$; CREATE POLICY read ON storage.objects USING(bucket_id=\'docs\');'}],[{path:'proposal.sql',content:'CREATE FUNCTION proposal() RETURNS int LANGUAGE sql AS $$ SELECT 1 $$;'}]);
 assert.deepEqual(result.entries.map(x=>x.status),['historical-candidate','proposal-only','definition-unresolved','definition-unresolved']);
 assert.equal(result.entries[3].evidence[0].markers[0],'storage-policy-literal-candidate');
 assert.match(result.limitations,/effective grants/);
});
