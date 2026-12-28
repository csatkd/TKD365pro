import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {documentReference,parseDocumentReference,fileExtension,DOCUMENT_ACCESS_SECONDS} from '../../artifacts/tkd365pro/src/lib/registrationDocumentReference.ts';
import {decideDocumentAccess} from '../../artifacts/api-server/src/legacy/routes/documents/access/decision.ts';
import {validateDocumentRequest} from '../../artifacts/api-server/src/legacy/routes/documents/access/validation.ts';
const project='https://fixture.supabase.co', bucket='athlete-certificates', path='athlete/sample/medical-certs/random.pdf';
test('canonical and same-project legacy references resolve without storing bearer tokens',()=>{
  assert.deepEqual(parseDocumentReference(documentReference(bucket,path),project),{bucket,path});
  for(const mode of ['public','sign','authenticated']) assert.deepEqual(parseDocumentReference(project+'/storage/v1/object/'+mode+'/'+bucket+'/'+path+'?token=old',project),{bucket,path});
});
test('reject unknown origins, bucket names and unsafe paths',()=>{
  for(const ref of ['https://evil.example/storage/v1/object/public/'+bucket+'/'+path,'javascript:alert(1)','tkd-doc:public/'+path,'tkd-doc:'+bucket+'/../a.pdf','tkd-doc:'+bucket+'/a//b.pdf',project+'/storage/v1/object/public/'+bucket+'/a%2Fb','tkd-doc:'+bucket+'/a%2f.pdf','tkd-doc:'+bucket+'/a\\b']) assert.equal(parseDocumentReference(ref,project),null,ref);
});
test('strict API body: client cannot choose TTL, role, project or arbitrary storage bucket',()=>{
  assert.deepEqual(validateDocumentRequest({bucket,path,action:'read'}),{bucket,path,action:'read'});
  for(const body of [{bucket,path,action:'read',expiresIn:999999},{bucket,path:'../x',action:'read'},{bucket:'other',path,action:'read'},{bucket,path,action:'share'},null,{bucket,path,action:'delete',user_id:'someone'}]) assert.equal(validateDocumentRequest(body),null);
});
test('bounded upload type and size, no executable formats',()=>{
  assert.equal(fileExtension({type:'application/pdf',size:1}),'pdf');
  assert.throws(()=>fileExtension({type:'text/html',size:1}));
  assert.throws(()=>fileExtension({type:'image/svg+xml',size:1}));
  assert.throws(()=>fileExtension({type:'application/pdf',size:0}));
  assert.throws(()=>fileExtension({type:'application/pdf',size:10*1024*1024+1}));
  assert.equal(DOCUMENT_ACCESS_SECONDS,60);
});
test('security migration denies direct storage reads even with legacy permissive policies',()=>{
  const sql=readFileSync(new URL('../../supabase/fixes/20261228_secure_registration_documents.sql',import.meta.url),'utf8');
  assert.match(sql,/AS RESTRICTIVE FOR SELECT TO PUBLIC USING \(NOT \(%s\)\)/);
  assert.match(sql,/AS RESTRICTIVE FOR UPDATE TO PUBLIC/);
  assert.match(sql,/AS RESTRICTIVE FOR DELETE TO PUBLIC/);
  assert.match(sql,/SET public=false/);
  assert.match(sql,/document_audit/);
  assert.match(sql,/date_of_birth <= current_date - interval '18 years'/);
});
test('API validates caller and records authorization before server-only signing',()=>{
  const route=readFileSync(new URL('../../artifacts/api-server/src/legacy/routes/documents/access/route.ts',import.meta.url),'utf8');
  assert.ok(route.indexOf('auth.getUser(token)') < route.indexOf("rpc('phase23_request_document_access'"));
  assert.ok(route.indexOf("rpc('phase23_request_document_access'") < route.indexOf('.createSignedUrl'));
  assert.match(route,/createSignedUrl\(input.path,seconds\)/);
  assert.match(route,/private, no-store/);
  const client=readFileSync(new URL('../../artifacts/tkd365pro/src/lib/registrationDocuments.ts',import.meta.url),'utf8');
  assert.doesNotMatch(client,/getPublicUrl|createSignedUrl|SERVICE_ROLE/);
});

// Execute exactly the decision function used by the HTTP adapter. All provider
// operations are simulated; no real credentials or real network are involved.
const call = async (action, overrides={}) => {
  const calls=[];
  const input={bucket,path,action};
  const deps={
    verifySession:async token=>{calls.push(['verifySession',token]);return true;},
    isConfigured:()=>{calls.push(['isConfigured']);return true;},
    authorize:async input=>{calls.push(['authorize',input]);return true;},
    sign:async (input,seconds)=>{calls.push(['sign',input,seconds]);return 'https://fixture.invalid/signed';},
    remove:async input=>{calls.push(['remove',input]);return true;},
    ...overrides,
  };
  return {result:await decideDocumentAccess(input,'synthetic.token.value',deps),calls,input};
};
test('document read verifies session, config, audited permission and only then signs for 60 seconds',async()=>{
  const {result,calls,input}=await call('read');
  assert.deepEqual(result,{status:200,body:{success:true,url:'https://fixture.invalid/signed'}});
  assert.deepEqual(calls,[['verifySession','synthetic.token.value'],['isConfigured'],['authorize',input],['sign',input,60]]);
});
test('invalid identity, missing config and denied grants never use privileged storage',async()=>{
  for (const action of ['read','delete']) {
    for(const [overrides,status,expected] of [
      [{verifySession:async()=>false},401,[]],
      [{isConfigured:()=>false},503,['verifySession']],
      [{authorize:async()=>false},403,['verifySession','isConfigured']],
      [{authorize:async()=>{throw Error('private path jwt secret');}},503,['verifySession','isConfigured']],
    ]) {
      const {result,calls}=await call(action,overrides);
      assert.equal(result.status,status);
      assert.equal(result.body.success,false);
      assert.equal(result.body.url,undefined);
      assert.doesNotMatch(JSON.stringify(result),/private path|jwt secret/);
      assert.deepEqual(calls.map(c=>c[0]),expected);
    }
  }
});
test('delete only after audit and no signing; provider failures never claim success',async()=>{
  const {result,calls,input}=await call('delete');
  assert.deepEqual(result,{status:200,body:{success:true}});
  assert.deepEqual(calls,[['verifySession','synthetic.token.value'],['isConfigured'],['authorize',input],['remove',input]]);
  assert.equal((await call('delete',{remove:async()=>false})).result.status,409);
  assert.equal((await call('read',{sign:async()=>null})).result.status,404);
  assert.equal((await call('read',{sign:async()=>{throw Error('secret');}})).result.status,503);
});
