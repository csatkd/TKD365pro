// Local, byte-verified handoff. Never publishes, connects to a database or starts
// a production service. The auditor's original manifest is a trust input.
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { lstat, mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { auditArtifacts, matchArtifactManifest } from './artifact-audit.mjs';
import { qualityPlan, qualityVerdict } from '../quality/plan.mjs';

const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const gitSha = value => typeof value === 'string' && /^[0-9a-f]{40}$/.test(value);
const safeRelative = value => typeof value === 'string' && value.length > 0 && !value.startsWith('/')
  && !/[\\:\x00-\x1f\x7f]/.test(value) && value.split('/').every(p => p && p !== '.' && p !== '..');
const below = (parent, child) => parent === child || child.startsWith(parent + path.sep);
const overlap = (a, b) => below(a,b) || below(b,a);

export function assertPassedQuality(report, revision) {
  if (!gitSha(revision) || report?.revision !== revision || report.mode !== 'full' || report.verdict !== 'automated-passed'
    || !Array.isArray(report.results) || qualityVerdict('full', qualityPlan('full'), report.results) !== 'automated-passed')
    throw new Error('Full quality report for the exact revision is required.');
}
function assertManifest(manifest, revision, mode) {
  if (!['fixture','candidate'].includes(mode) || !gitSha(revision) || manifest?.revision !== revision
    || manifest?.schema !== 1 || manifest.mode !== mode || manifest.status !== 'passed'
    || manifest.publication !== 'blocked' || !Array.isArray(manifest.findings) || manifest.findings.length)
    throw new Error('A passed audit manifest for the exact revision and mode is required.');
  for (const kind of ['web','api']) {
    const files = manifest[kind]?.files;
    if (!Array.isArray(files) || !files.length || manifest[kind].number !== files.length)
      throw new Error('Invalid manifest inventory.');
    const seen = new Set();
    for (const f of files) {
      if (!safeRelative(f?.path) || seen.has(f.path) || !Number.isSafeInteger(f.bytes) || f.bytes < 0
        || typeof f.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(f.sha256))
        throw new Error('Invalid manifest entry.');
      seen.add(f.path);
    }
    for (const p of seen) {
      const parts=p.split('/');
      for(let i=1;i<parts.length;i++) if(seen.has(parts.slice(0,i).join('/'))) throw new Error('Invalid manifest path collision.');
    }
    if (manifest[kind].treeSha256 !== digest(JSON.stringify(files))
      || manifest[kind].bytes !== files.reduce((sum,f)=>sum+f.bytes,0))
      throw new Error('Invalid manifest summary.');
  }
}
async function fileMatches(file, record) {
  const info=await lstat(file);
  if (!info.isFile() || info.isSymbolicLink() || info.size !== record.bytes) throw new Error('Handoff inventory mismatch.');
  const bytes=await readFile(file);
  if (bytes.length!==record.bytes || digest(bytes)!==record.sha256) throw new Error('Handoff checksum mismatch.');
  return bytes;
}
async function ordinaryDirectory(dir) {
  const info=await lstat(dir);
  if (!info.isDirectory() || info.isSymbolicLink()) throw new Error('Invalid handoff directory.');
}

/** Verify transferred bytes against an independently retained original manifest.
 * No environment configuration or network access is needed for verification. */
export async function verifyHandoff({ directory, trustedManifest, revision, mode }) {
  assertManifest(trustedManifest, revision, mode);
  await ordinaryDirectory(directory);
  const names=(await readdir(directory)).sort();
  if (names.join('|')!=='api|release-artifacts.json|web') throw new Error('Unexpected handoff root entries.');
  const manifestPath=path.join(directory,'release-artifacts.json');
  const info=await lstat(manifestPath);
  if (!info.isFile() || info.isSymbolicLink()) throw new Error('Invalid included manifest.');
  const included=JSON.parse(await readFile(manifestPath,'utf8'));
  assertManifest(included,revision,mode);
  if (!matchArtifactManifest(trustedManifest,included) || !isDeepStrictEqual(trustedManifest,included)) throw new Error('Included manifest differs from trusted manifest.');
  for (const kind of ['web','api']) {
    const root=path.join(directory,kind);
    await ordinaryDirectory(root);
    const expected=new Map(trustedManifest[kind].files.map(f=>[f.path,f]));
    const prefixes=new Set();
    for(const name of expected.keys()){
      const parts=name.split('/');
      for(let i=1;i<parts.length;i++) prefixes.add(parts.slice(0,i).join('/'));
    }
    async function scan(dir,prefix=''){
      for(const name of await readdir(dir)){
        const relative=prefix+name;
        if(!safeRelative(relative)) throw new Error('Unsafe handoff path.');
        const full=path.join(dir,name), stat=await lstat(full);
        if(stat.isSymbolicLink()) throw new Error('Handoff symlink is forbidden.');
        if(stat.isDirectory()){
          if(!prefixes.has(relative)) throw new Error('Unexpected handoff directory.');
          await scan(full,relative+'/');
        } else {
          const record=expected.get(relative);
          if(!stat.isFile() || !record) throw new Error('Unexpected handoff file.');
          await fileMatches(full,record);
          expected.delete(relative);
        }
      }
    }
    await scan(root);
    if(expected.size) throw new Error('Missing handoff file.');
  }
  return {revision,mode,status:'verified',publication:'blocked',webFiles:trustedManifest.web.number,apiFiles:trustedManifest.api.number};
}

/** Build a new private directory only from the audited web and API files.
 * No archive, dependency install, secret, source tree or overwrite. */
export async function prepareHandoff({ webDir, apiDir, outputParent, trustedManifest, revision, mode, env }) {
  assertManifest(trustedManifest,revision,mode);
  await ordinaryDirectory(webDir);
  await ordinaryDirectory(apiDir);
  const web=await realpath(webDir), api=await realpath(apiDir);
  await ordinaryDirectory(outputParent);
  const parent=await realpath(outputParent);
  if(overlap(web,api)||overlap(web,parent)||overlap(api,parent)) throw new Error('Handoff output must be outside build roots.');
  const actual=await auditArtifacts({webDir:web,apiDir:api,mode,env,revision});
  assertManifest(actual,revision,mode);
  if(!matchArtifactManifest(trustedManifest,actual) || !isDeepStrictEqual(trustedManifest,actual)) throw new Error('Source build differs from trusted audit.');
  // Unique private directory; on failure remove only this new directory.
  const directory=await mkdtemp(path.join(parent,'handoff-'+mode+'-'+revision.slice(0,12)+'-'));
  try{
    for(const [kind,source] of [['web',web],['api',api]]){
      const target=path.join(directory,kind);
      await mkdir(target,{mode:0o700});
      for(const record of actual[kind].files){
        const bytes=await fileMatches(path.join(source,record.path),record);
        const out=path.join(target,record.path);
        await mkdir(path.dirname(out),{recursive:true,mode:0o700});
        await writeFile(out,bytes,{flag:'wx',mode:0o600});
      }
    }
    await writeFile(path.join(directory,'release-artifacts.json'),JSON.stringify(actual,null,2)+'\n',{flag:'wx',mode:0o600});
    const verification=await verifyHandoff({directory,trustedManifest,revision,mode});
    return {directory,...verification};
  }catch(error){
    await rm(directory,{recursive:true,force:true});
    throw error;
  }
}
