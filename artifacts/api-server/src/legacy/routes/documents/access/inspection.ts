import { createHash } from 'node:crypto';
import type { RequestDocument } from './validation';

export const maxDocumentBytes = (bucket: RequestDocument['bucket']) => (bucket === 'club-registration-docs' ? 50 : 10) * 1024 * 1024;
export type InspectionStatus = 'clean' | 'quarantined' | 'unavailable';
export type InspectionReason = 'clean' | 'format' | 'size' | 'malware' | 'scanner' | 'storage';
export type Inspection = {status: InspectionStatus; reason: InspectionReason; sha256: string | null; size: number | null; mime: string | null};
export type Scanner = (bytes: Buffer) => Promise<'clean' | 'infected' | 'unavailable'>;
export type CheckedDocument = {inspection: Inspection; bytes?: Buffer};

const starts = (b: Buffer, prefix: string) => b.subarray(0,prefix.length).equals(Buffer.from(prefix));
const formatByExtension: Record<string,string> = {
  pdf:'application/pdf', jpg:'image/jpeg', jpeg:'image/jpeg', png:'image/png', webp:'image/webp',
  tif:'image/tiff', tiff:'image/tiff', doc:'application/msword',
  docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

// Structural screening only, not authenticity, full decoding or a malware scan.
// Office files are attachments, never embedded. For OOXML, require the expected
// central directory entries and reject encrypted entries and macro containers.
function wordZip(bytes: Buffer): boolean {
  const min = Math.max(0,bytes.length-65_557);
  let end=-1;
  for(let i=bytes.length-22;i>=min;i--) {
    if(bytes.readUInt32LE(i)===0x06054b50 && i+22+bytes.readUInt16LE(i+20)===bytes.length){end=i;break;}
  }
  if(end<0 || bytes.readUInt16LE(end+4)!==0 || bytes.readUInt16LE(end+6)!==0) return false;
  const count=bytes.readUInt16LE(end+10), size=bytes.readUInt32LE(end+12), offset=bytes.readUInt32LE(end+16);
  if(!count || count>5000 || bytes.readUInt16LE(end+8)!==count || offset+size!==end) return false;
  let pos=offset, total=0;
  const names=new Set<string>();
  for(let i=0;i<count;i++) {
    if(pos+46>end || bytes.readUInt32LE(pos)!==0x02014b50) return false;
    const flags=bytes.readUInt16LE(pos+8), method=bytes.readUInt16LE(pos+10);
    const nameLength=bytes.readUInt16LE(pos+28), extra=bytes.readUInt16LE(pos+30), comment=bytes.readUInt16LE(pos+32);
    const local=bytes.readUInt32LE(pos+42), next=pos+46+nameLength+extra+comment;
    if((flags&1)!==0 || ![0,8].includes(method) || !nameLength || next>end || local+30>offset || bytes.readUInt32LE(local)!==0x04034b50) return false;
    total+=bytes.readUInt32LE(pos+24);
    if(total>100*1024*1024) return false;
    const name=bytes.toString('utf8',pos+46,pos+46+nameLength);
    if(name.startsWith('/') || name.includes('\\') || name.split('/').some(part=>part==='..') || /vbaProject|\.bin$/i.test(name) || names.has(name)) return false;
    names.add(name); pos=next;
  }
  return pos===end && names.has('[Content_Types].xml') && names.has('word/document.xml');
}

export function detectDocumentMime(bytes: Buffer, input: RequestDocument): string | null {
  const ext=input.path.split('.').at(-1)?.toLowerCase()??'';
  const mime=formatByExtension[ext];
  if(!mime || bytes.length<8) return null;
  if(['doc','docx','tif','tiff'].includes(ext) && input.bucket!=='club-registration-docs') return null;
  switch(ext) {
    case 'pdf': return starts(bytes,'%PDF-') && bytes.subarray(Math.max(0,bytes.length-2048)).includes(Buffer.from('%%EOF')) ? mime : null;
    case 'jpg': case 'jpeg': return bytes[0]===0xff && bytes[1]===0xd8 && bytes[2]===0xff && bytes.at(-2)===0xff && bytes.at(-1)===0xd9 ? mime : null;
    case 'png': return bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])) && bytes.length>=20 && bytes.subarray(-8,-4).toString()==='IEND' ? mime : null;
    case 'webp': return bytes.length>=12 && starts(bytes,'RIFF') && bytes.toString('ascii',8,12)==='WEBP' && bytes.readUInt32LE(4)+8===bytes.length ? mime : null;
    case 'tif': case 'tiff': return ['49492a00','4d4d002a'].includes(bytes.subarray(0,4).toString('hex')) ? mime : null;
    case 'doc': return bytes.subarray(0,8).toString('hex')==='d0cf11e0a1b11ae1' ? mime : null;
    case 'docx': return wordZip(bytes) ? mime : null;
    default: return null;
  }
}

export function failedInspection(reason: 'size'|'storage'|'scanner'): Inspection {
  return {status:reason==='size'?'quarantined':'unavailable',reason,sha256:null,size:null,mime:null};
}
export async function inspectDocument(input: RequestDocument, bytes: Buffer, scan: Scanner): Promise<CheckedDocument> {
  if(!bytes.length || bytes.length>maxDocumentBytes(input.bucket)) return {inspection:failedInspection('size')};
  const sha256=createHash('sha256').update(bytes).digest('hex');
  const mime=detectDocumentMime(bytes,input);
  const facts={sha256,size:bytes.length,mime};
  if(!mime) return {inspection:{...facts,status:'quarantined',reason:'format'}};
  const verdict=await scan(bytes).catch(()=> 'unavailable' as const);
  if(verdict!=='clean') return {inspection:{...facts,status:verdict==='infected'?'quarantined':'unavailable',reason:verdict==='infected'?'malware':'scanner'}};
  return {inspection:{...facts,status:'clean',reason:'clean'},bytes};
}
export class DocumentSizeError extends Error {}
/** Bound actual response bytes, even when the remote size is missing or false. */
export async function readBoundedResponse(response: Response, max: number): Promise<Buffer> {
  if(response.status!==200 || !response.body) { await response.body?.cancel().catch(()=>{}); throw Error('Object unavailable'); }
  const declared=response.headers.get('content-length');
  if(declared !== null && (!/^\d+$/.test(declared) || Number(declared)>max)) {
    await response.body.cancel().catch(()=>{}); throw new DocumentSizeError();
  }
  const reader=response.body.getReader(); const chunks: Buffer[]=[]; let length=0;
  try {
    for(;;) {
      const next=await reader.read(); if(next.done)break;
      length+=next.value.byteLength;
      if(length>max) throw new DocumentSizeError();
      chunks.push(Buffer.from(next.value));
    }
    if(declared!==null && length!==Number(declared)) throw Error('Object incomplete');
    return Buffer.concat(chunks,length);
  } finally { await reader.cancel().catch(()=>{}); reader.releaseLock(); }
}
