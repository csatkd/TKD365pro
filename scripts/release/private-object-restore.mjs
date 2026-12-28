// Offline verification of an isolated local export. No Storage API, credentials,
// download, deletion or extraction. The trusted manifest must be retained
// separately from the backup; caller is responsible for securing it.
import { createHash } from 'node:crypto';
import { lstat, readdir, open } from 'node:fs/promises';
import { constants } from 'node:fs';
import path from 'node:path';

const buckets=new Set(['athlete-certificates','athlete-files','athlete-documents','club-registration-docs']);
const safePart=s=>typeof s==='string'&&s.length>0&&s.length<=255&&s!=='.'&&s!=='..'&&!/[\\\/:\x00-\x1f\x7f]/.test(s);
const maxBytes=bucket=>(bucket==='club-registration-docs'?50:10)*1024*1024;
const fail=()=>{throw Error('Private object inventory or checksum mismatch');};

/** Verify an export tree relative to a separately trusted manifest.
 * File paths are never returned or logged. Use a private, immutable local
 * export, not a filesystem shared with an untrusted concurrent writer.
 */
export async function verifyPrivateObjectRestore(directory,manifest){
  if(manifest?.schema!==1||!['synthetic','staging'].includes(manifest.scope)||!Array.isArray(manifest.objects)||!manifest.objects.length||manifest.objects.length>20000)fail();
  const expected=new Map(),prefixes=new Set();
  for(const obj of manifest.objects){
    if(!buckets.has(obj?.bucket)||typeof obj.path!=='string'||obj.path.length>1000||!obj.path.split('/').every(safePart)||!Number.isSafeInteger(obj.bytes)||obj.bytes<=0||obj.bytes>maxBytes(obj.bucket)||typeof obj.sha256!=='string'||!/^[a-f0-9]{64}$/.test(obj.sha256))fail();
    const key=obj.bucket+'/'+obj.path;
    if(expected.has(key))fail();expected.set(key,obj);
    const parts=key.split('/');for(let i=1;i<parts.length;i++)prefixes.add(parts.slice(0,i).join('/'));
  }
  for(const key of expected.keys())if(prefixes.has(key))fail();
  const root=path.resolve(directory);const info=await lstat(root);
  if(!info.isDirectory()||info.isSymbolicLink())fail();
  let verified=0,totalBytes=0;
  async function visit(dir,prefix=''){
    for(const name of await readdir(dir)){
      if(!safePart(name))fail();
      const key=prefix+name,full=path.join(dir,name),stat=await lstat(full);
      if(stat.isSymbolicLink())fail();
      if(stat.isDirectory()){if(!prefixes.has(key))fail();await visit(full,key+'/');continue;}
      const record=expected.get(key);
      if(!record||!stat.isFile()||stat.size!==record.bytes)fail();
      const handle=await open(full,constants.O_RDONLY|constants.O_NOFOLLOW);
      try{
        const opened=await handle.stat();if(!opened.isFile()||opened.size!==record.bytes)fail();
        const hash=createHash('sha256');let read=0;
        for await(const chunk of handle.createReadStream({autoClose:false,highWaterMark:65536})){
          read+=chunk.length;if(read>record.bytes)fail();hash.update(chunk);
        }
        if(read!==record.bytes||hash.digest('hex')!==record.sha256)fail();
      }finally{await handle.close();}
      verified++;totalBytes+=record.bytes;expected.delete(key);
    }
  }
  await visit(root);
  if(expected.size)fail();
  return {scope:manifest.scope,verified,totalBytes,status:'exact-bytes-verified',publication:'blocked'};
}
