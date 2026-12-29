type Proof={status:string;key_status:string;key_id:string;digest:string;fingerprint:string};
type PublicKey={status:string;key_id:string;spki:string};
const hex=(bytes:ArrayBuffer)=>Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
const decode=(value:string)=>{const b=Uint8Array.from(atob(value),c=>c.charCodeAt(0));if(btoa(String.fromCharCode(...b))!==value)throw Error('Base64');return b;};
const stable=(v:unknown):string=> {
 if(Array.isArray(v))return '['+v.map(stable).join(',')+']';
 if(v!==null&&typeof v==='object')return '{'+Object.entries(v).sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,x])=>JSON.stringify(k)+':'+stable(x)).join(',')+'}';
 return JSON.stringify(v);
};
// No document bytes leave the device. Only the anchor ID and public key ID are queried.
export async function verifyPassportArchive(fileText:string,lookupAnchor:(id:string)=>Promise<Proof>,lookupKey:(id:string)=>Promise<PublicKey>):Promise<boolean>{
 try{
  if(fileText.length>200000)return false;
  const a=JSON.parse(fileText);
  if(a.format!=='tkd365-grade-archive-v1'||a.algorithm!=='Ed25519'||! /^[0-9a-f]{64}$/.test(a.keyId)||typeof a.content!=='string'||typeof a.signature!=='string'||a.content.length>87384)return false;
  const content=decode(a.content),signature=decode(a.signature);
  if(content.length>65536||signature.length!==64)return false;
  const d=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(content));
  if(d.format!==a.format||d.keyId!==a.keyId||! /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(d.anchor)||! /^[0-9a-f]{64}$/.test(d.anchor_digest)||typeof d.anchor_content!=='string'||d.anchor_content.length>87384)return false;
  const anchored=decode(d.anchor_content);
  if(hex(await crypto.subtle.digest('SHA-256',anchored))!==d.anchor_digest||stable(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(anchored)))!==stable({...d.receipt,status:'current'}))return false;
  const proof=await lookupAnchor(d.anchor),key=await lookupKey(a.keyId);
  if(proof.status!=='current'||!['active','retired'].includes(proof.key_status)||key.status!==proof.key_status||proof.digest!==d.anchor_digest||proof.key_id!==a.keyId||key.key_id!==a.keyId||proof.fingerprint!==d.receipt?.fingerprint)return false;
  const spki=decode(key.spki);
  if(hex(await crypto.subtle.digest('SHA-256',spki))!==a.keyId)return false;
  const publicKey=await crypto.subtle.importKey('spki',spki,{name:'Ed25519'},false,['verify']);
  return await crypto.subtle.verify({name:'Ed25519'},publicKey,signature,content);
 }catch{return false;}
}
