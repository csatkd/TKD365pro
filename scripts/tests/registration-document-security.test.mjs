import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {documentReference,parseDocumentReference,fileExtension,DOCUMENT_ACCESS_SECONDS} from '../../artifacts/tkd365pro/src/lib/registrationDocumentReference.ts';
import {createServer} from 'node:net';
import { createHash } from 'node:crypto';
import {inspectDocument,detectDocumentMime,readBoundedResponse,DocumentSizeError,maxDocumentBytes} from '../../artifacts/api-server/src/legacy/routes/documents/access/inspection.ts';
import {scannerEndpoint,parseClamdVerdict,scanWithClamd} from '../../artifacts/api-server/src/legacy/routes/documents/access/clamd.ts';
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
test('API verifies caller before privileged inspection and never returns a signed URL',()=>{
  const route=readFileSync(new URL('../../artifacts/api-server/src/legacy/routes/documents/access/route.ts',import.meta.url),'utf8');
  assert.ok(route.indexOf('auth.getUser(token)') < route.indexOf("rpc('phase23_request_document_access'"));
  assert.ok(route.indexOf("rpc('phase23_request_document_access'") < route.indexOf('.createSignedUrl'));
  assert.match(route,/createSignedUrl\(input.path,60\)/);
  assert.match(route,/private, no-store/);
  assert.match(route,/new Response\(new Uint8Array\(bytes\)/);
  assert.match(route,/phase25_record_inspection/);
  const client=readFileSync(new URL('../../artifacts/tkd365pro/src/lib/registrationDocuments.ts',import.meta.url),'utf8');
  assert.doesNotMatch(client,/getPublicUrl|createSignedUrl|SERVICE_ROLE/);
  assert.match(client,/URL.createObjectURL\(blob\)/);
  assert.match(client,/requestDocument\(client,bucket,path,'inspect'\)/);
});
const pdf=Buffer.from('%PDF-1.7\nsynthetic fixture\n%%EOF');
const input={bucket,path,action:'read'};
const call=async(action,overrides={})=>{
  const calls=[];const request={bucket,path,action};
  const deps={
    verifySession:async token=>{calls.push(['verifySession',token]);return true;},
    isConfigured:()=>{calls.push(['isConfigured']);return true;},
    authorize:async input=>{calls.push(['authorize',input]);return true;},
    inspect:async input=>{calls.push(['inspect',input]);return inspectDocument(input,pdf,async()=> 'clean');},
    remove:async input=>{calls.push(['remove',input]);return true;},
    ...overrides,
  };
  return {result:await decideDocumentAccess(request,'synthetic.token.value',deps),calls,input:request};
};
test('document read and inspect revalidate after scan and return only exact inspected bytes on read',async()=>{
  for(const action of ['read','inspect']){
    const {result,calls,input}=await call(action);
    assert.deepEqual(result.body,{success:true});
    assert.equal(result.status,200);
    if(action==='read')assert.deepEqual(result.document,{bytes:pdf,mime:'application/pdf'});
    else assert.equal(result.document,undefined);
    assert.deepEqual(calls,[['verifySession','synthetic.token.value'],['isConfigured'],['authorize',input],['inspect',input],['verifySession','synthetic.token.value'],['authorize',input]]);
  }
});
test('invalid session, missing configuration and denied grants do not inspect or remove',async()=>{
  for(const action of ['read','inspect','delete']){
    for(const [overrides,status,expected] of [
      [{verifySession:async()=>false},401,[]],
      [{isConfigured:()=>false},503,['verifySession']],
      [{authorize:async()=>false},403,['verifySession','isConfigured']],
      [{authorize:async()=>{throw Error('private path jwt secret');}},503,['verifySession','isConfigured']],
    ]){
      const {result,calls}=await call(action,overrides);
      assert.equal(result.status,status);assert.equal(result.body.success,false);
      assert.equal(result.document,undefined);
      assert.doesNotMatch(JSON.stringify(result),/private path|jwt secret/);
      assert.deepEqual(calls.map(c=>c[0]),expected);
    }
  }
});
test('authorization revoked during scan prevents delivery',async()=>{
  let n=0;
  const {result}=await call('read',{authorize:async()=>++n===1});
  assert.equal(result.status,403);assert.equal(result.document,undefined);
});
test('delete only after audit, no inspection; no false success on provider error',async()=>{
  const {result,calls,input}=await call('delete');
  assert.deepEqual(result,{status:200,body:{success:true}});
  assert.deepEqual(calls,[['verifySession','synthetic.token.value'],['isConfigured'],['authorize',input],['remove',input]]);
  assert.equal((await call('delete',{remove:async()=>false})).result.status,409);
  assert.equal((await call('read',{inspect:async()=>null})).result.status,503);
  assert.equal((await call('read',{inspect:async()=>{throw Error('secret');}})).result.status,503);
});
test('content screening distinguishes type mismatch; hash is for exact bytes and no delivery on infected or outage',async()=>{
  assert.equal(detectDocumentMime(pdf,input),'application/pdf');
  for(const bytes of [Buffer.from('<html>fake PDF</html>'),Buffer.from('%PDF-1.7 truncated'),Buffer.alloc(0)]){
    const r=await inspectDocument(input,bytes,async()=>{throw Error('scanner must not run');});
    assert.equal(r.inspection.status,'quarantined');assert.equal(r.bytes,undefined);
  }
  for(const verdict of ['infected','unavailable']){
    const checked=await inspectDocument(input,pdf,async()=>verdict);
    assert.equal(checked.bytes,undefined);
    assert.equal(checked.inspection.status,verdict==='infected'?'quarantined':'unavailable');
    const {result}=await call('read',{inspect:async()=>checked});
    assert.equal(result.status,verdict==='infected'?422:503);
    assert.equal(result.document,undefined);
  }
  const r=await inspectDocument(input,pdf,async()=> 'clean');
  assert.equal(r.inspection.sha256,createHash('sha256').update(pdf).digest('hex'));
  assert.equal(maxDocumentBytes('club-registration-docs'),50*1024*1024);
});
test('stream cap blocks declared and actual oversize, rejects partial/mismatched responses',async()=>{
  assert.deepEqual(await readBoundedResponse(new Response('abc'),3),Buffer.from('abc'));
  await assert.rejects(readBoundedResponse(new Response('ab',{headers:{'content-length':'5'}}),3),DocumentSizeError);
  await assert.rejects(readBoundedResponse(new Response('abcd'),3),DocumentSizeError);
  await assert.rejects(readBoundedResponse(new Response('ab',{headers:{'content-length':'3'}}),3),/incomplete/);
  await assert.rejects(readBoundedResponse(new Response('ab',{status:206}),3),/unavailable/);
});
test('scanner configuration is local-only and malformed verdicts fail closed',()=>{
  assert.equal(scannerEndpoint({TKD365_CLAMD_LOCAL_PORT:'65536'}),null);
  assert.equal(scannerEndpoint({TKD365_CLAMD_SOCKET:'../../bad'}),null);
  assert.deepEqual(scannerEndpoint({TKD365_CLAMD_SOCKET:'/run/clamav/clamd.ctl'}),{path:'/run/clamav/clamd.ctl'});
  assert.deepEqual(scannerEndpoint({TKD365_CLAMD_LOCAL_PORT:'3310'}),{host:'127.0.0.1',port:3310});
  assert.equal(parseClamdVerdict('stream: OK\0'),'clean');
  assert.equal(parseClamdVerdict('stream: Synthetic FOUND\0'),'infected');
  for(const raw of ['stream: OK','stream: INSTREAM size limit exceeded. ERROR\0','stream: OK\0extra','other: OK\0'])assert.equal(parseClamdVerdict(raw),'unavailable');
});
test('local fake clamd receives exact framed bytes, clean/infected/error and timeout are distinct',async()=>{
  for(const [response,expected] of [['stream: OK\0','clean'],['stream: Fixture FOUND\0','infected'],['stream: ERROR\0','unavailable'],[null,'unavailable']]){
    const connections=new Set();let captured;
    const server=createServer(socket=>{
      connections.add(socket);socket.on('close',()=>connections.delete(socket));socket.on('error',()=>{});
      let wire=Buffer.alloc(0);
      socket.on('data',chunk=>{
        wire=Buffer.concat([wire,chunk]);if(wire.length<10)return;
        let cursor=10;const chunks=[];
        while(cursor+4<=wire.length){
          const len=wire.readUInt32BE(cursor);cursor+=4;
          if(len===0){captured=Buffer.concat(chunks);if(response)socket.end(response);return;}
          if(cursor+len>wire.length)return;
          chunks.push(wire.subarray(cursor,cursor+len));cursor+=len;
        }
      });
    });
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    try{
      assert.equal(await scanWithClamd(pdf,{host:'127.0.0.1',port:server.address().port},response?1000:150),expected);
      assert.deepEqual(captured,pdf);
    }finally{for(const socket of connections)socket.destroy();await new Promise(resolve=>server.close(resolve));}
  }
});

test('document expiry warnings use civil dates, today and thirty-day boundary',async()=>{
  const {documentExpiry}=await import('../../artifacts/tkd365pro/src/lib/documentExpiry.ts');
  assert.deepEqual(documentExpiry('2026-12-27','2026-12-28'),{kind:'expired',days:-1});
  assert.deepEqual(documentExpiry('2026-12-28','2026-12-28'),{kind:'due',days:0});
  assert.deepEqual(documentExpiry('2027-01-27','2026-12-28'),{kind:'due',days:30});
  assert.equal(documentExpiry('2027-01-28','2026-12-28'),null);
  assert.equal(documentExpiry('2026-02-30','2026-02-28'),null);
  assert.equal(documentExpiry(null,'2026-12-28'),null);
});
