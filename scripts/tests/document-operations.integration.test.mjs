import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer as createHttpServer} from 'node:http';
import {createServer as createScannerServer} from 'node:net';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
const express=createRequire(new URL('../../artifacts/api-server/package.json',import.meta.url))('express');
const ORIGIN='https://tkd365-phase26.invalid', SERVICE='synthetic-only-service-key', ANON='synthetic-only-anon-key';
const labelJwt=label=>`${label}.eyJzdWIiOiJmaXh0dXJlIn0.signature`;
const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'content-type':'application/json'}});
const club='club-registration-docs', athlete='athlete-certificates';
const ids=['A','B','C','D','E','F'];
const objects=new Map();
const identities=new Map();
const byLabel=new Map();
for(const [index,label] of ids.entries()){
  const userId=`00000000-0000-0000-0000-00000000000${index+1}`;
  const bucket=['A','B','E'].includes(label)?club:athlete;
  const path=bucket===club?`dossier-${label}/forms/document.pdf`:`athlete/${label}/medical-certs/document.pdf`;
  const bytes=Buffer.concat([Buffer.from('%PDF-1.7\nTKD26-'+label+'\n'),Buffer.alloc(140000,65+index),Buffer.from('\n%%EOF')]);
  const doc={label,bucket,path,bytes,id:`00000000-0000-0000-0000-00000000001${index+1}`,status:null,allowed:true,signs:0};
  const identity={token:labelJwt(label),doc,user:{id:userId,aud:'authenticated',role:'authenticated',email:`${label}@example.test`,app_metadata:{provider:'email'},user_metadata:{},created_at:'2026-01-01T00:00:00Z'},profile:{id:userId,role:bucket===club?'club':'athlete',is_active:true,is_admin:false,is_super_admin:false}};
  identities.set(identity.token,identity);byLabel.set(label,identity);objects.set(bucket+'/'+path,doc);
}
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function until(predicate,description){
  for(let i=0;i<500;i++){if(predicate())return;await delay(10);}
  throw Error('Fixture timeout: '+description);
}
const totalSigns=()=>[...objects.values()].reduce((sum,doc)=>sum+doc.signs,0);

test('real Express document route: multi-club surge, inspected bytes, revocation, quarantine and recovery; synthetic providers only',async t=>{
  const savedFetch=globalThis.fetch;
  const keys=['SUPABASE_URL','SUPABASE_ANON_KEY','SUPABASE_SERVICE_ROLE_KEY','TKD365_CLAMD_SOCKET','TKD365_CLAMD_LOCAL_PORT'];
  const savedEnv=new Map(keys.map(k=>[k,process.env[k]]));
  process.env.SUPABASE_URL=ORIGIN;process.env.SUPABASE_ANON_KEY=ANON;process.env.SUPABASE_SERVICE_ROLE_KEY=SERVICE;
  delete process.env.TKD365_CLAMD_SOCKET;
  const sockets=new Set(),held=new Map(),outcome=new Map([['A','hold'],['C','hold'],['D','hold'],['E','infected'],['F','error']]);
  const scanner=createScannerServer(socket=>{
    sockets.add(socket);socket.on('close',()=>sockets.delete(socket));socket.on('error',()=>{});
    let wire=Buffer.alloc(0),parsed=false;
    socket.on('data',chunk=>{
      if(parsed)return;
      wire=Buffer.concat([wire,chunk]);if(wire.length<10)return;
      assert.equal(wire.subarray(0,10).toString(),'zINSTREAM\0');
      let cursor=10;const chunks=[];
      while(cursor+4<=wire.length){
        const length=wire.readUInt32BE(cursor);cursor+=4;
        if(length===0){
          parsed=true;
          const bytes=Buffer.concat(chunks);
          // Match the complete bytes rather than trusting a declared identity.
          const doc=[...objects.values()].find(d=>d.bytes.equals(bytes));
          if(!doc){socket.end('stream: ERROR\0');return;}
          const mode=outcome.get(doc.label);
          if(mode==='hold')held.set(doc.label,socket);
          else socket.end(mode==='infected'?'stream: Synthetic FOUND\0':mode==='error'?'stream: ERROR\0':'stream: OK\0');
          return;
        }
        if(cursor+length>wire.length)return;
        chunks.push(wire.subarray(cursor,cursor+length));cursor+=length;
      }
    });
  });
  let server;
  t.after(async()=>{
    for(const socket of sockets)socket.destroy();
    server?.closeAllConnections();
    await Promise.all([new Promise(resolve=>scanner.close(resolve)),server?new Promise(resolve=>server.close(resolve)):Promise.resolve()]);
    globalThis.fetch=savedFetch;
    for(const [key,value] of savedEnv){if(value===undefined)delete process.env[key];else process.env[key]=value;}
  });
  await new Promise(resolve=>scanner.listen(0,'127.0.0.1',resolve));
  process.env.TKD365_CLAMD_LOCAL_PORT=String(scanner.address().port);
  let recorded=0,scopeRequests=0;
  globalThis.fetch=async(input,init)=>{
    const url=new URL(input instanceof Request?input.url:String(input));
    if(url.origin!==ORIGIN)return savedFetch(input,init);
    const headers=new Headers(init?.headers??(input instanceof Request?input.headers:undefined));
    const token=headers.get('authorization')?.replace(/^Bearer\s+/i,'');
    const identity=identities.get(token);
    const method=(init?.method??(input instanceof Request?input.method:'GET')).toUpperCase();
    const raw=typeof init?.body==='string'?init.body:input instanceof Request&&method!=='GET'?await input.clone().text():'';
    const body=raw?JSON.parse(raw):{};
    if(url.pathname==='/auth/v1/user')return identity?json(identity.user):json({message:'Invalid session',code:'invalid_token'},401);
    if(url.pathname==='/rest/v1/user_profiles')return identity?json(identity.profile):json({message:'Profile missing'},404);
    const key=body.p_bucket+'/'+body.p_path, doc=objects.get(key);
    if(url.pathname==='/rest/v1/rpc/phase23_request_document_access'){
      assert.equal(headers.get('apikey'),ANON);scopeRequests++;
      return json(!!identity&&identity.doc===doc&&doc.allowed===true);
    }
    if(url.pathname==='/rest/v1/rpc/phase25_document_state'){
      assert.equal(headers.get('apikey'),SERVICE);
      return json(doc?{object_id:doc.id,deletion_pending:false,quarantined:doc.status==='quarantined'}:null);
    }
    if(url.pathname==='/rest/v1/rpc/phase25_record_inspection'){
      assert.equal(headers.get('apikey'),SERVICE);assert.ok(doc);
      assert.equal(body.p_object_id,doc.id);
      assert.equal(body.p_sha256,createHash('sha256').update(doc.bytes).digest('hex'));
      assert.equal(body.p_size,doc.bytes.length);assert.equal(body.p_mime,'application/pdf');
      doc.status=body.p_status;recorded++;return json(true);
    }
    const signPrefix='/storage/v1/object/sign/';
    if(url.pathname.startsWith(signPrefix)){
      const objectKey=decodeURIComponent(url.pathname.slice(signPrefix.length));
      const item=objects.get(objectKey);assert.ok(item);
      if(method==='POST'){
        assert.equal(headers.get('apikey'),SERVICE);assert.equal(body.expiresIn,60);item.signs++;
        return json({signedURL:'/object/sign/'+objectKey+'?token=synthetic-internal-only'});
      }
      assert.equal(method,'GET');assert.equal(url.searchParams.get('token'),'synthetic-internal-only');
      assert.equal(init?.redirect,'error');assert.equal(init?.cache,'no-store');
      return new Response(item.bytes,{headers:{'content-type':'application/pdf','content-length':String(item.bytes.length)}});
    }
    throw Error('Unexpected synthetic provider operation '+url.pathname);
  };
  const {createLegacyRouter}=await import('../../artifacts/api-server/src/legacy/router.ts');
  const app=express();app.use(express.json());app.use('/api',createLegacyRouter());
  server=createHttpServer(app);
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const request=async(who,target=who,action='read')=>{
    const actor=byLabel.get(who),doc=byLabel.get(target).doc;
    const result=await savedFetch(`http://127.0.0.1:${server.address().port}/api/documents/access`,{
      method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${actor.token}`},body:JSON.stringify({bucket:doc.bucket,path:doc.path,action}),
    });
    return {status:result.status,headers:result.headers,bytes:Buffer.from(await result.arrayBuffer())};
  };
  const successful=(result,target)=>{
    assert.equal(result.status,200);
    assert.equal(result.headers.get('x-tkd365-document'),'inspected');
    assert.equal(result.headers.get('content-type'),'application/pdf');
    assert.match(result.headers.get('cache-control'),/no-store/);
    assert.equal(result.headers.get('content-length'),String(byLabel.get(target).doc.bytes.length));
    assert.deepEqual(result.bytes,byLabel.get(target).doc.bytes);
  };
  // A reserves 50 MiB, C 10 MiB: a second large club is throttled and another
  // call for A cannot starve other accounts. Denied scopes never touch Storage.
  const runningA=request('A').catch(error=>({error}));
  await until(()=>held.has('A'),'club A scan');
  const runningC=request('C').catch(error=>({error}));
  await until(()=>held.has('C'),'athlete C scan');
  const burst=Array.from({length:24},(_,i)=>i%4===0?request('A','B'):request(['A','B','C'][i%3]));
  const results=await Promise.all(burst);
  let denied=0,busy=0;
  for(const [i,res] of results.entries()){
    if(i%4===0){assert.equal(res.status,403);denied++;}
    else{assert.equal(res.status,429);assert.equal(res.headers.get('retry-after'),'2');assert.equal(res.headers.get('x-tkd365-document-busy'),'1');busy++;}
    assert.equal(res.headers.get('x-tkd365-document'),null);
    assert.doesNotMatch(res.bytes.toString(),/synthetic-internal-only|service-key|%PDF/);
  }
  assert.equal(totalSigns(),2);
  held.get('A').end('stream: OK\0');held.get('C').end('stream: OK\0');
  successful(await runningA,'A');successful(await runningC,'C');
  const next=await request('B');successful(next,'B');

  const revoked=request('D').catch(error=>({error}));await until(()=>held.has('D'),'revocable scan');
  byLabel.get('D').doc.allowed=false;held.get('D').end('stream: OK\0');
  const afterRevoke=await revoked;assert.equal(afterRevoke.status,403);assert.equal(afterRevoke.headers.get('x-tkd365-document'),null);

  assert.equal((await request('E')).status,422);const signs=byLabel.get('E').doc.signs;
  assert.equal((await request('E')).status,422);assert.equal(byLabel.get('E').doc.signs,signs);
  assert.equal((await request('F')).status,503);outcome.set('F','clean');
  successful(await request('F'),'F');
  const inspect=await request('B','B','inspect');assert.equal(inspect.status,200);assert.equal(inspect.headers.get('x-tkd365-document'),null);
  assert.equal(JSON.parse(inspect.bytes.toString()).success,true);
  console.log('PHASE26_HTTP_LOAD_PASSED',JSON.stringify({burst:results.length,denied,busy,scopeChecks:scopeRequests,recorded,scope:'local HTTP; fake Storage/Auth/clamd'}));
});
