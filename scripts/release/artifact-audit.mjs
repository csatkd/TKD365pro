import { createHash } from 'node:crypto';
import { lstat, readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { gzipSync } from 'node:zlib';

export const FIXTURE_ORIGIN='https://tkd365-ci.invalid';
export const FIXTURE_KEY='ci-fixture-only-not-a-production-key';
export const MAX_INITIAL_GZIP=2*1024*1024; // conservative regression ceiling, not network latency
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const safePath=p=>typeof p==='string' && p.length>0 && !p.startsWith('/') && !p.includes('\\') &&
  p.split('/').every(part=>part!=='' && part!=='.' && part!=='..' && !/[\x00-\x1f\x7f]/.test(part));
const jwtRole=value=>{
  try {
    const parts=value.split('.');
    if(parts.length!==3)return null;
    const payload=JSON.parse(Buffer.from(parts[1],'base64url').toString('utf8'));
    return typeof payload.role==='string'?{role:payload.role,ref:payload.ref}:null;
  }catch{return null;}
};
function origin(value) {
  try {
    const u=new URL(value);
    return u.protocol==='https:' && !u.username && !u.password && u.pathname==='/' && !u.search && !u.hash && !u.port
      ? u.origin : null;
  } catch{return null;}
}
function browserKey(value,expected) {
  if(typeof value!=='string'||value.length<15)return false;
  if(/^sb_publishable_[A-Za-z0-9_-]{12,}$/.test(value))return true;
  const jwt=jwtRole(value);
  const ref=expected && new URL(expected).hostname.match(/^([a-z0-9]+)\.supabase\.co$/)?.[1];
  return jwt?.role==='anon' && Boolean(ref) && jwt.ref===ref;
}
/** No network calls, no secrets or URLs are returned. Candidate checks are structural only. */
export function configurationFindings(mode,env) {
  if(!['fixture','candidate'].includes(mode))throw new Error('Unsupported audit mode');
  const errors=[];
  if(env.BASE_PATH!=='/')errors.push('ROOT_BASE_REQUIRED');
  const port=Number(env.PORT);
  if(!Number.isSafeInteger(port)||port<1||port>65535)errors.push('INVALID_PORT');
  if(Object.keys(env).some(k=>/^VITE_.*(?:SERVICE_ROLE|SECRET|PASSWORD|DATABASE_URL|PRIVATE_KEY)/i.test(k)&&env[k]))errors.push('PRIVILEGED_BROWSER_VARIABLE');
  if(mode==='fixture'){
    if(env.VITE_SUPABASE_URL!==FIXTURE_ORIGIN||env.SUPABASE_URL!==FIXTURE_ORIGIN||
       env.VITE_SUPABASE_ANON_KEY!==FIXTURE_KEY||env.SUPABASE_ANON_KEY!==FIXTURE_KEY)errors.push('FIXTURE_ENV_MISMATCH');
  }else{
    const expected=origin(env.TKD365_EXPECTED_SUPABASE_ORIGIN);
    const web=origin(env.VITE_SUPABASE_URL),api=origin(env.SUPABASE_URL);
    if(!expected||new URL(expected).hostname.endsWith('.invalid')||web!==expected||api!==expected)errors.push('PROJECT_ORIGIN_MISMATCH');
    if(!browserKey(env.VITE_SUPABASE_ANON_KEY,expected)||!browserKey(env.SUPABASE_ANON_KEY,expected))errors.push('NON_PUBLIC_OR_WRONG_PROJECT_KEY');
    if(env.NODE_ENV!=='production')errors.push('PRODUCTION_BUILD_REQUIRED');
  }
  return errors;
}
const forbiddenPublic=name=>name.split('/').some(p=>/^\./.test(p)||/^node_modules$/i.test(p))||
  /\.(?:map|sql|pem|key|env|bak|sqlite|dump|zip|tar|gz)$/i.test(name);
const isText=name=>/\.(?:js|mjs|cjs|html|css|json|txt|svg|webmanifest)$/i.test(name);
function textFindings(text) {
  const hits=[];
  if(/sb_secret_[A-Za-z0-9_-]{20,}/.test(text))hits.push('SECRET_KEY_PATTERN');
  if(/-----BEGIN (?:RSA |EC |OPENSSH |ENCRYPTED )?PRIVATE KEY-----/.test(text))hits.push('PRIVATE_KEY_PATTERN');
  if(/postgres(?:ql)?:\/\/[^\s"'<>:/]+:[^\s"'<>@]+@[^\s"'<>/]+/i.test(text))hits.push('DB_CONNECTION_PATTERN');
  for(const match of text.matchAll(/eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{20,}/g)){
    if(['service_role','supabase_admin'].includes(jwtRole(match[0])?.role)){hits.push('PRIVILEGED_JWT_PATTERN');break;}
  }
  return hits;
}

async function inventory(root,kind,findings,env,mode) {
  const files=new Map(); let hasFixtureOrigin=false,hasFixtureKey=false,hasExpectedOrigin=false,hasExpectedKey=false;
  const scan=async(dir,prefix='')=>{
    const entries=await readdir(dir,{withFileTypes:true});
    for(const entry of entries.sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0)){
      const relative=prefix+entry.name;
      if(!safePath(relative)){findings.add(kind+':UNSAFE_PATH');continue;}
      const full=path.join(dir,entry.name);
      const info=await lstat(full);
      if(info.isSymbolicLink()){findings.add(kind+':SYMLINK');continue;}
      if(info.isDirectory()){if(kind==='web'&&forbiddenPublic(relative))findings.add('web:PRIVATE_DIRECTORY');else await scan(full,relative+'/');continue;}
      if(!info.isFile()){findings.add(kind+':SPECIAL_FILE');continue;}
      if(kind==='web'&&forbiddenPublic(relative))findings.add('web:FORBIDDEN_FILE');
      if(kind==='api'&&relative.split('/').some(p=>/^\.(?:env|git)/i.test(p)))findings.add('api:PRIVATE_FILE');
      const bytes=await readFile(full);
      files.set(relative,{path:relative,bytes:bytes.length,sha256:digest(bytes)});
      if(/\.(?:js|mjs|cjs|html|json|map)$/i.test(relative)){
        const value=bytes.toString('utf8');
        if(/\/ai\/chat-completion|\b(?:OPENAI_API_KEY|ANTHROPIC_API_KEY|GEMINI_API_KEY|PERPLEXITY_API_KEY)\b|api\.openai\.com|api\.anthropic\.com|api\.perplexity\.ai|generativelanguage\.googleapis\.com|@rocketnew\/llm-sdk/i.test(value))
          findings.add(kind+':RETIRED_PAID_AI_REFERENCE');
      }
      if(kind==='web'&&isText(relative)){
        const value=bytes.toString('utf8');
        for(const issue of textFindings(value))findings.add('web:'+issue);
        if(/\.(?:js|mjs)$/i.test(relative)){
          hasFixtureOrigin ||= value.includes(FIXTURE_ORIGIN);
          hasFixtureKey ||= value.includes(FIXTURE_KEY);
          if(mode==='candidate'){
            if(env.VITE_SUPABASE_URL)hasExpectedOrigin ||= value.includes(env.VITE_SUPABASE_URL.replace(/\/$/,''));
            if(env.VITE_SUPABASE_ANON_KEY)hasExpectedKey ||= value.includes(env.VITE_SUPABASE_ANON_KEY);
          }
        }
      }
    }
  };
  try {
    const info=await lstat(root);if(!info.isDirectory()||info.isSymbolicLink())throw Error();
    await scan(root);
  }catch{findings.add(kind+':BUILD_NOT_READABLE');}
  return {files,hasFixtureOrigin,hasFixtureKey,hasExpectedOrigin,hasExpectedKey};
}
function entryPaths(html) {
  // Only the Vite-produced direct JS/CSS entries, not external fonts or lazy imports.
  return [...new Set([...html.matchAll(/<(?:script|link)\b[^>]*?\b(?:src|href)=["']([^"']+)["'][^>]*>/gi)]
    .map(m=>m[1]).filter(value=>/^\/assets\/[^?#]+\.(?:js|mjs|css)$/i.test(value)).map(v=>v.slice(1)))].sort();
}
export async function auditArtifacts({webDir,apiDir,mode='fixture',env={},revision=null}) {
  const findings=new Set(configurationFindings(mode,env));
  if(path.resolve(webDir)===path.resolve(apiDir)||path.resolve(apiDir).startsWith(path.resolve(webDir)+path.sep)||path.resolve(webDir).startsWith(path.resolve(apiDir)+path.sep))findings.add('BUILD_ROOTS_OVERLAP');
  const web=await inventory(webDir,'web',findings,env,mode),api=await inventory(apiDir,'api',findings,env,mode);
  for(const required of ['index.html','manifest.json','sw.js'])if(!web.files.get(required)?.bytes)findings.add('web:MISSING_'+required);
  if(!api.files.get('index.mjs')?.bytes)findings.add('api:MISSING_ENTRY');
  if(mode==='fixture'&&(!web.hasFixtureOrigin||!web.hasFixtureKey))findings.add('web:FIXTURE_NOT_VERIFIED');
  if(mode==='candidate'){
    if(web.hasFixtureOrigin||web.hasFixtureKey)findings.add('web:FIXTURE_IN_CANDIDATE');
    if(!web.hasExpectedOrigin||!web.hasExpectedKey)findings.add('web:EXPECTED_PUBLIC_CONFIG_NOT_FOUND');
  }
  let initialGzip=0,entries=[];
  if(web.files.has('index.html'))try{
    const html=await readFile(path.join(webDir,'index.html'),'utf8');
    entries=entryPaths(html);
    if(!entries.some(v=>/\.m?js$/i.test(v)))findings.add('web:MISSING_JS_ENTRY');
    for(const name of entries){if(!safePath(name)||!web.files.has(name)){findings.add('web:MISSING_REFERENCED_ASSET');continue;}initialGzip+=gzipSync(await readFile(path.join(webDir,name))).length;}
    if(initialGzip>MAX_INITIAL_GZIP)findings.add('web:INITIAL_GZIP_BUDGET_EXCEEDED');
    if(/\b(?:src|href)=["']\/src\//.test(html))findings.add('web:UNBUILT_SOURCE_ENTRY');
  }catch{findings.add('web:INDEX_UNREADABLE');}
  const sorted=map=>[...map.values()].sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
  const summarize=map=>{const files=sorted(map);return {files,number:files.length,bytes:files.reduce((sum,x)=>sum+x.bytes,0),treeSha256:digest(JSON.stringify(files))};};
  return {
    schema:1,revision:/^[a-f0-9]{40}$/.test(revision??'')?revision:null,mode,
    status:findings.size?'failed':'passed',findings:[...findings].sort(),
    publication:'blocked',publicationReasons:mode==='fixture'?['ISOLATED_FIXTURE_NEVER_PUBLISH']:['MANUAL_PRODUCTION_AUTHORIZATION_REQUIRED','LIVE_RLS_AND_RECOVERY_REVIEW_REQUIRED'],
    metrics:{initialGzipBytes:initialGzip,initialGzipLimit:MAX_INITIAL_GZIP,directEntries:entries.length},
    web:summarize(web.files),api:summarize(api.files),
  };
}
/** Detect missing, extra or changed files; the saved manifest must come from a trusted source. */
export function matchArtifactManifest(expected,actual) {
  if(!expected||!actual||expected.schema!==1||actual.schema!==1||expected.status!=='passed'||actual.status!=='passed'||expected.mode!==actual.mode)return false;
  for(const kind of ['web','api']){
    const a=expected[kind]?.files,b=actual[kind]?.files;
    if(!Array.isArray(a)||!Array.isArray(b)||a.length!==b.length)return false;
    if(a.some((x,i)=>!safePath(x.path)||x.path!==b[i].path||x.bytes!==b[i].bytes||x.sha256!==b[i].sha256))return false;
  }
  return true;
}
