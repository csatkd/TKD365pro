import { isDeepStrictEqual } from 'node:util';
import { createHash, createPrivateKey, createPublicKey, sign, verify } from 'node:crypto';
export type GradeArchive = { format:'tkd365-grade-archive-v1';algorithm:'Ed25519';keyId:string;content:string;signature:string };
const digest=(value:Buffer)=>createHash('sha256').update(value).digest('hex');
export function gradeKeyId(pem:string):string {
 const key=createPrivateKey(pem);
 if(key.asymmetricKeyType!=='ed25519')throw Error('Ed25519 key required');
 return digest(createPublicKey(key).export({type:'spki',format:'der'}));
}
export function signGradeArchive(receipt:unknown,pem:string):GradeArchive {
 if(!receipt||typeof receipt!=='object')throw Error('Receipt required');
 const r=receipt as Record<string,unknown>;
 if(r.kind!=='diplome_grade'||r.status!=='current'||typeof r.id!=='string'||typeof r.fingerprint!=='string'||!/^[0-9a-f]{64}$/.test(r.fingerprint)||typeof r.issued_at!=='string'||!r.payload)throw Error('Current issued receipt required');
 const key=createPrivateKey(pem);
 if(key.asymmetricKeyType!=='ed25519')throw Error('Ed25519 key required');
 const keyId=digest(createPublicKey(key).export({type:'spki',format:'der'}));
 // The exact UTF-8 bytes, not a reserialized object, are signed. No signer-provided time claim.
 const fields={id:r.id,kind:r.kind,version:r.version,fingerprint:r.fingerprint,issued_at:r.issued_at,token:r.token,payload:r.payload};
 const anchored=r.anchor!==undefined||r.anchor_digest!==undefined||r.anchor_content!==undefined;
 if(anchored&&!validAnchor(r,fields))throw Error('Invalid archive anchor');
 const content=Buffer.from(JSON.stringify({format:'tkd365-grade-archive-v1',keyId,receipt:fields,...(anchored?{anchor:r.anchor,anchor_digest:r.anchor_digest,anchor_content:r.anchor_content}:{})}),'utf8');
 return {format:'tkd365-grade-archive-v1',algorithm:'Ed25519',keyId,content:content.toString('base64'),signature:sign(null,content,key).toString('base64')};
}
export function verifyGradeArchive(archive:GradeArchive,trustedPem:string):boolean {
 try{
  const key=createPublicKey(trustedPem);
  if(key.asymmetricKeyType!=='ed25519'||archive.format!=='tkd365-grade-archive-v1'||archive.algorithm!=='Ed25519'||archive.keyId!==digest(key.export({type:'spki',format:'der'})))return false;
  const bytes=Buffer.from(archive.content,'base64'),signature=Buffer.from(archive.signature,'base64');
  if(bytes.length>65536||signature.length!==64||bytes.toString('base64')!==archive.content||signature.toString('base64')!==archive.signature)return false;
  const decoded=JSON.parse(bytes.toString('utf8'));
  return decoded.format===archive.format&&decoded.keyId===archive.keyId&&verify(null,bytes,key,signature);
 }catch{return false;}
}

// The anchor hashes the exact canonical PostgreSQL receipt bytes; no lossy JSON reserialization.
function validAnchor(record:Record<string,unknown>,fields:unknown):boolean {
 try {
  if(typeof record.anchor!=='string'||! /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(record.anchor)||typeof record.anchor_digest!=='string'||typeof record.anchor_content!=='string')return false;
  const bytes=Buffer.from(record.anchor_content,'base64');
  if(bytes.length>65536||bytes.toString('base64')!==record.anchor_content||digest(bytes)!==record.anchor_digest)return false;
  const parsed=JSON.parse(bytes.toString('utf8'));
  return isDeepStrictEqual(parsed,{...(fields as object),status:'current'});
 }catch{return false;}
}
export function verifyAnchoredGradeArchive(archive:GradeArchive,trustedPem:string,proof:{status:string;key_status:string;key_id:string;digest:string;fingerprint:string},anchorId:string):boolean {
 try {
  if(proof.status!=='current'||!['active','retired'].includes(proof.key_status)||proof.key_id!==archive.keyId||!verifyGradeArchive(archive,trustedPem))return false;
  const decoded=JSON.parse(Buffer.from(archive.content,'base64').toString('utf8'));
  return decoded.anchor===anchorId&&decoded.anchor_digest===proof.digest&&decoded.receipt?.fingerprint===proof.fingerprint&&validAnchor(decoded,decoded.receipt);
 }catch{return false;}
}
