import test from 'node:test';
import assert from 'node:assert/strict';
import { auditPrivileges, storageClientOperations } from '../release/schema-privilege-audit.mjs';
test('recognizes overloaded signatures without declaring privileges effective',()=>{
 const r=auditPrivileges(`
 CREATE OR REPLACE FUNCTION public.score(p_id uuid, p_amount int DEFAULT 0) RETURNS int LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$ SELECT 1 $$;
 CREATE FUNCTION public.score(p_id uuid, p_name text) RETURNS int SECURITY INVOKER LANGUAGE sql AS $$ SELECT 1 $$;
 GRANT EXECUTE ON FUNCTION public.score(uuid, integer) TO authenticated;
 REVOKE ALL PRIVILEGES ON FUNCTION public.score(uuid, text) FROM PUBLIC, anon;
 GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO service_role;
 ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
 -- GRANT EXECUTE ON FUNCTION public.score(uuid,text) TO anon;
 `,['score'],[]);
 assert.deepEqual(r.routines.map(x=>x.inputTypes),[['uuid','integer'],['uuid','text']]);
 assert.equal(r.routines[0].searchPath,'explicit-empty');
 assert.equal(r.routines[1].searchPath,'not-explicit-in-declaration');
 assert.deepEqual(r.privileges.map(x=>[x.action,x.inputTypes,x.knownRoles]),[['grant',['uuid','integer'],['authenticated']],['revoke',['uuid','text'],['public','anon']]]);
 assert.equal(r.schemaWide.length,2);
});
test('unknown type syntax stays unresolved, and string defaults are never returned',()=>{
 const r=auditPrivileges(`CREATE FUNCTION public.test(p public.example, x weird_type DEFAULT 'synthetic-secret') RETURNS int SECURITY DEFINER SET search_path TO public AS $$ SELECT 1 $$;`,['test'],[]);
 assert.equal(r.routines[0].inputTypes,null);
 assert.equal(r.routines[0].searchPath,'explicit-review-required');
 assert.doesNotMatch(JSON.stringify(r),/synthetic-secret/);
});
test('storage flags separate explicit insert and bucket-only policy markers',()=>{
 const r=auditPrivileges(`
 INSERT INTO storage.buckets (id,name,public) VALUES('docs','docs',false);
 CREATE POLICY broad ON storage.objects FOR SELECT TO authenticated USING(bucket_id='docs');
 CREATE POLICY scoped ON storage.objects FOR SELECT TO anon USING(bucket_id='docs' AND owner=auth.uid());
 INSERT INTO storage.buckets (id,name,public) VALUES('other-secret','other-secret',true);
 `,[],['docs']);
 assert.deepEqual(r.bucketEvidence,[
 {name:'docs',kind:'insert-public-flag',flag:'false'},
 {name:'docs',kind:'policy-reference',command:'select',knownRoles:['authenticated'],bucketOnly:true},
 {name:'docs',kind:'policy-reference',command:'select',knownRoles:['anon'],bucketOnly:false}]);
 assert.doesNotMatch(JSON.stringify(r),/other-secret/);
});

test('direct storage operations are inventoried without returning paths or credentials',()=>{
 const operations=storageClientOperations(`client.storage.from('docs').getPublicUrl('private-key.pdf');
 client.storage .from('docs') .createSignedUrl('hidden-filename.pdf', 60);
 client.storage.from('untracked').upload('unknown-secret', file);
 client.storage.from(dynamicBucket).remove(['path']);`,['docs']);
 assert.deepEqual(operations,[{name:'docs',methods:['createSignedUrl','getPublicUrl']}]);
 assert.doesNotMatch(JSON.stringify(operations),/private-key|hidden-filename|unknown-secret/);
});
