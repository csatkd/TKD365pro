import { createHash, createPrivateKey, createPublicKey, sign, verify } from 'node:crypto';
export type GradeArchive = { format:'tkd365-grade-archive-v1';algorithm:'Ed25519';keyId:string;content:string;signature:string };
const digest=(value:Buffer)=>createHash('sha256').update(value).digest('hex');
export function signGradeArchive(receipt:unknown,pem:string):GradeArchive {
 if(!receipt||typeof receipt!=='object')throw Error('Receipt required');
 const r=receipt as Record<string,unknown>;
 if(r.kind!=='diplome_grade'||r.status!=='current'||typeof r.id!=='string'||typeof r.fingerprint!=='string'||!/^[0-9a-f]{64}$/.test(r.fingerprint)||typeof r.issued_at!=='string'||!r.payload)throw Error('Current issued receipt required');
 const key=createPrivateKey(pem);
 if(key.asymmetricKeyType!=='ed25519')throw Error('Ed25519 key required');
 const keyId=digest(createPublicKey(key).export({type:'spki',format:'der'}));
 // The exact UTF-8 bytes, not a reserialized object, are signed. No signer-provided time claim.
 const content=Buffer.from(JSON.stringify({format:'tkd365-grade-archive-v1',keyId,receipt:{id:r.id,kind:r.kind,version:r.version,fingerprint:r.fingerprint,issued_at:r.issued_at,token:r.token,payload:r.payload}}),'utf8');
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
