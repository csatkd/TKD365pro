import { mkdtempSync, mkdirSync, readdirSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

// Purely local isolated cluster; never inherit PGHOST, DATABASE_URL,
// connection strings, tokens, options or any destination from the caller.
if (process.argv.length !== 2) throw Error('No arguments accepted');
if (process.getuid?.() === 0) throw Error('Run the disposable fixture as a non-root user');
const installed = '/usr/lib/postgresql';
const candidates = existsSync(installed)
  ? readdirSync(installed).filter(n => /^\d+$/.test(n) && Number(n)>=15).sort((a,b)=>Number(b)-Number(a))
  : [];
const bin = candidates.map(v=>join(installed,v,'bin'))
  .find(p=>['initdb','pg_ctl','psql'].every(x=>existsSync(join(p,x))));
if (!bin) throw Error('PostgreSQL >=15 binaries unavailable; fixture cannot be marked passed');
const dir=mkdtempSync(join(tmpdir(),'tkd365-schema21-'));
const data=join(dir,'data'), socket=join(dir,'socket');
mkdirSync(socket,{mode:0o700});
if (!/^\/[A-Za-z0-9/_.-]+$/.test(dir)) throw Error('Unsupported temporary directory path');
const env={PATH:'/usr/bin:/bin',HOME:dir,LANG:'C',LC_ALL:'C',TZ:'UTC'};
const run=(exe,args,timeout=45000)=>{
  const r=spawnSync(join(bin,exe),args,{env,encoding:'utf8',timeout,maxBuffer:1024*1024});
  if(r.error||r.status!==0)throw Error(exe+' failed: '+String(r.error??r.stderr).slice(0,3500));
  return (r.stdout??'')+(r.stderr??'');
};
let started=false;
try {
  run('initdb',['-D',data,'--username=fixture_admin','--auth-local=trust','--auth-host=reject','--no-locale','--encoding=UTF8']);
  // No network listeners, private 0700 Unix socket, no pre-existing database.
  run('pg_ctl',['-D',data,'-l',join(dir,'postgres.log'),'-o',"-F -h '' -k "+socket+" -p 17657",'-w','-t','20','start']);
  started=true;
  const args=['-X','-w','-h',socket,'-p','17657','-U','fixture_admin','-v','ON_ERROR_STOP=1'];
  const database='tkd365_phase18_fixture';
  run('psql',[...args,'-d','postgres','-c','CREATE DATABASE '+database]);
  const psql=(...extra)=>run('psql',[...args,'-d',database,...extra]);
  const expectedFailure=(pattern,...extra)=>{
    const r=spawnSync(join(bin,'psql'),[...args,'-d',database,...extra],{env,encoding:'utf8',timeout:45000});
    if(r.error || r.status===0 || !pattern.test(r.stderr??''))throw Error('Expected targeted SQL rejection');
  };
  psql('-c','CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY); CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN;');
  const proposal=fileURLToPath(new URL('./schema-core-fixture.sql',import.meta.url));
  const marker="SET tkd365.phase18_fixture='local-disposable'";
  expectedFailure(/phase18 requires a fresh isolated disposable fixture/,'-f',proposal);
  psql('-c',marker,'-f',proposal);
  expectedFailure(/phase18 requires a fresh isolated disposable fixture/,'-c',marker,'-f',proposal);
  const business=fileURLToPath(new URL('./schema-business-fixture.sql',import.meta.url));
  const access=fileURLToPath(new URL('./schema-business-access-fixture.sql',import.meta.url));
  const businessMarker="SET tkd365.phase19_fixture='local-disposable'";
  expectedFailure(/phase19 requires the empty isolated phase18 fixture/,'-f',business);
  psql('-c',businessMarker,'-f',business);
  expectedFailure(/phase19 requires the empty isolated phase18 fixture/,'-c',businessMarker,'-f',business);
  expectedFailure(/phase19 access requires empty isolated business fixture/,'-f',access);
  psql('-c',businessMarker,'-f',access);
  expectedFailure(/phase19 access requires empty isolated business fixture/,'-c',businessMarker,'-f',access);
  const completion=fileURLToPath(new URL('./schema-completion-fixture.sql',import.meta.url));
  const completionMarker="SET tkd365.phase20_fixture='local-disposable'";
  expectedFailure(/phase20 requires empty isolated phase19 fixture/,'-f',completion);
  psql('-c',completionMarker,'-f',completion);
  expectedFailure(/phase20 requires empty isolated phase19 fixture/,'-c',completionMarker,'-f',completion);
  const docs=fileURLToPath(new URL('./schema-document-fixture.sql',import.meta.url));
  const docsMarker="SET tkd365.phase21_fixture='local-disposable'";
  expectedFailure(/phase21 requires empty isolated phase20 fixture/,'-f',docs);
  psql('-c',docsMarker,'-f',docs);
  expectedFailure(/phase21 requires empty isolated phase20 fixture/,'-c',docsMarker,'-f',docs);
  psql('-f',fileURLToPath(new URL('./schema-document-fixture-test.sql',import.meta.url)));
  for(const role of ['anon','authenticated','service_role']) {
    for(const query of [
      'SELECT id FROM storage.buckets',
      "UPDATE storage.buckets SET public=true",
      "INSERT INTO storage.objects(bucket_id,name,mime_type) VALUES ('athlete-documents','forged.pdf','application/pdf')",
      "UPDATE fixture21.document_links SET verified=true",
      'DELETE FROM storage.objects',
      "UPDATE fixture21.published_media SET active=true"
    ]) expectedFailure(/permission denied/,'-c','SET ROLE '+role+'; '+query);
  }
  expectedFailure(/permission denied/,'-c','SET ROLE service_role; SELECT id FROM storage.objects');
  console.log('SCHEMA_DOCUMENT_FIXTURE_PASSED: 6 private synthetic buckets, exact object/club/athlete scope, published media exception, no client writes or service-role access.');

} finally {
  // pg_ctl can have started postgres before raising an error; use its private
  // data directory to stop it even when startup reporting was interrupted.
  if(started||existsSync(join(data,'postmaster.pid')))run('pg_ctl',['-D',data,'-m','fast','-w','-t','15','stop']);
  rmSync(dir,{recursive:true,force:true});
}
