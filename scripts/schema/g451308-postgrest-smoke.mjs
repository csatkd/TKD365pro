import {spawn} from 'node:child_process';
import {createHmac,randomUUID} from 'node:crypto';
import {writeFileSync} from 'node:fs';
import {join} from 'node:path';

const b64=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
const token=(secret,sub,role='authenticated')=>{
 const header=b64({alg:'HS256',typ:'JWT'});
 const payload=b64({iss:'tkd365-g451308',aud:'authenticated',role,sub,iat:Math.floor(Date.now()/1000),exp:Math.floor(Date.now()/1000)+180});
 const unsigned=header+'.'+payload;
 return unsigned+'.'+createHmac('sha256',secret).update(unsigned).digest('base64url');
};
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));

export async function runG451308({bin,dir,socket,run,query,save}){
 const ids={f:randomUUID(),l:randomUUID(),a:randomUUID(),b:randomUUID(),ua:randomUUID(),ub:randomUUID(),league:randomUUID(),federation:randomUUID(),inactive:randomUUID(),athlete:randomUUID()};
 const secret='g451308-synthetic-only-secret-not-for-production-'+randomUUID();
 const dbPassword='g451308-'+randomUUID();
 const port=18765;
 let server;
 const report={schema:1,scope:'g45.13.08-real-postgrest-http-disposable-postgresql',productionAccess:0,productionCredentialsRead:0,publication:'blocked',externalAttestation:'not-provided',httpTransport:'not-tested',tests:{}};
 try{
  query(`BEGIN;
  CREATE ROLE authenticator LOGIN NOINHERIT PASSWORD '${dbPassword}';
  GRANT anon,authenticated TO authenticator;
  INSERT INTO public.federations(id,name) VALUES('${ids.f}','G45.13.08 synthetic federation');
  INSERT INTO public.ligues(id,name,code,status,federation_id) VALUES('${ids.l}','G45.13.08 synthetic league','G451308','actif','${ids.f}');
  INSERT INTO public.clubs(id,name,code,status,ligue_id) VALUES
   ('${ids.a}','G45.13.08 synthetic club A','G451308A','actif','${ids.l}'),
   ('${ids.b}','G45.13.08 synthetic club B','G451308B','actif','${ids.l}');
  INSERT INTO auth.users(id) VALUES('${ids.ua}'),('${ids.ub}'),('${ids.league}'),('${ids.federation}'),('${ids.inactive}'),('${ids.athlete}');
  INSERT INTO public.user_profiles(id,email,role,is_active,is_super_admin,is_independent_organizer,club_id,ligue_id) VALUES
   ('${ids.ua}','a@g451308.invalid','club',true,false,false,'${ids.a}','${ids.l}'),
   ('${ids.ub}','b@g451308.invalid','club',true,false,false,'${ids.b}','${ids.l}'),
   ('${ids.league}','league@g451308.invalid','ligue',true,false,false,NULL,'${ids.l}'),
   ('${ids.federation}','federation@g451308.invalid','federation',true,false,false,NULL,NULL),
   ('${ids.inactive}','inactive@g451308.invalid','club',false,false,false,'${ids.a}','${ids.l}'),
   ('${ids.athlete}','athlete@g451308.invalid','athlete',true,false,false,NULL,NULL);
  INSERT INTO public.phase393a_federal_authority(actor_id,federation_id) VALUES('${ids.federation}','${ids.f}');\n  CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
   SELECT COALESCE(NULLIF(current_setting('request.jwt.claim.sub',true),''),NULLIF(current_setting('request.jwt.claims',true)::jsonb->>'sub',''))::uuid
  $$;
  GRANT USAGE ON SCHEMA public,auth TO anon,authenticated,authenticator;
  GRANT EXECUTE ON FUNCTION auth.uid() TO anon,authenticated;
  COMMIT;`);
  const config=join(dir,'g451308-postgrest.conf');
  writeFileSync(config,[
   "db-uri = \"postgres://authenticator:"+dbPassword+"@/postgres?host="+socket+"&port=17655\"",
   'db-schemas = "public"',
   'db-anon-role = "anon"',
   'jwt-secret = "'+secret+'"',
   'jwt-aud = "authenticated"',
   'server-host = "127.0.0.1"',
   'server-port = '+port,
   'log-level = "error"',
   'db-pool = 4',
   'openapi-mode = "follow-privileges"'
  ].join('\n')+'\n');
  server=spawn('postgrest',[config],{cwd:dir,env:{PATH:process.env.PATH??'/usr/bin:/bin',HOME:dir},stdio:['ignore','ignore','pipe']});
  let serverError='';
  server.stderr.on('data',chunk=>{serverError=(serverError+chunk.toString()).slice(-2000);});
  let ready=false;
  for(let i=0;i<60;i++){
   if(server.exitCode!==null)throw Error('PostgREST exited before readiness: '+serverError.slice(-500));
   try{const res=await fetch('http://127.0.0.1:'+port+'/',{signal:AbortSignal.timeout(1000)});if(res.ok){ready=true;break;}}catch{}
   await delay(250);
  }
  if(!ready)throw Error('PostgREST HTTP readiness timeout: '+serverError.slice(-500));
  report.httpTransport='real-postgrest-v18-http';
  const call=async(sub,method='GET')=>{
   const res=await fetch('http://127.0.0.1:'+port+'/rpc/g45_finance_clubs',{method,headers:{Authorization:'Bearer '+token(secret,sub),'Content-Type':'application/json'}});
   const body=await res.text();
   let json;try{json=JSON.parse(body);}catch{json=null;}
   return {status:res.status,body:json??body};
  };
  const a=await call(ids.ua);
  if(a.status!==200||!Array.isArray(a.body)||a.body.length!==1||a.body[0].club_id!==ids.a||a.body[0].can_write!==true)throw Error('Club A HTTP/RLS isolation failed: '+JSON.stringify(a));
  report.tests.clubA='passed';
  const b=await call(ids.ub);
  if(b.status!==200||!Array.isArray(b.body)||b.body.length!==1||b.body[0].club_id!==ids.b||b.body[0].can_write!==true)throw Error('Club B HTTP/RLS isolation failed: '+JSON.stringify(b));
  report.tests.clubB='passed';
  const league=await call(ids.league);
  if(league.status!==200||!Array.isArray(league.body)||league.body.length!==2||league.body.some(x=>x.can_write!==false))throw Error('League read-only HTTP scope failed: '+JSON.stringify(league));
  report.tests.leagueReadOnly='passed';
  const federation=await call(ids.federation);
  if(federation.status!==200||!Array.isArray(federation.body)||federation.body.length!==2||federation.body.some(x=>x.can_write!==false))throw Error('Federation read-only HTTP scope failed: '+JSON.stringify(federation));
  report.tests.federationReadOnly='passed';
  const inactive=await call(ids.inactive);
  if(inactive.status===200&&Array.isArray(inactive.body)&&inactive.body.length)throw Error('Inactive identity unexpectedly received finance scope: '+JSON.stringify(inactive));
  report.tests.inactiveIdentity='denied-or-empty';
  const athlete=await call(ids.athlete);
  if(athlete.status!==200||!Array.isArray(athlete.body)||athlete.body.length!==0)throw Error('Unauthorized athlete received finance scope: '+JSON.stringify(athlete));
  report.tests.unauthorizedAthlete='denied-or-empty';
  const replay=await call(ids.ua);
  if(replay.status!==a.status||JSON.stringify(replay.body)!==JSON.stringify(a.body))throw Error('Identical HTTP replay was not stable');
  report.tests.httpReplay='passed';
  report.status='passed';
  report.runtimeCompatibility='postgrest-v18-http-and-disposable-postgresql-qualified';
  save('g451308-postgrest-http.json',report);
  console.log('G451308_POSTGREST_HTTP_PASSED '+JSON.stringify(report));
  return report;
 }finally{
  if(server&&server.exitCode===null){server.kill('SIGTERM');await Promise.race([new Promise(resolve=>server.once('exit',resolve)),delay(5000)]);if(server.exitCode===null)server.kill('SIGKILL');}
  query(`CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
   SELECT nullif(current_setting('fixture.uid',true),'')::uuid
  $$;
  DELETE FROM public.user_profiles WHERE id IN ('${ids.ua}','${ids.ub}','${ids.league}','${ids.federation}','${ids.inactive}','${ids.athlete}');
  DELETE FROM public.phase393a_federal_authority WHERE actor_id='${ids.federation}';
  DELETE FROM auth.users WHERE id IN ('${ids.ua}','${ids.ub}','${ids.league}','${ids.federation}','${ids.inactive}','${ids.athlete}');
  DELETE FROM public.clubs WHERE id IN ('${ids.a}','${ids.b}');
  DELETE FROM public.ligues WHERE id='${ids.l}';
  DELETE FROM public.federations WHERE id='${ids.f}';
  REVOKE anon,authenticated FROM authenticator;
  DROP ROLE authenticator;`);
 } }
}
