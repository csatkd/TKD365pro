// The public portal never accepts arbitrary database output, or a document lookup by name.
export const referencePattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const digestPattern = /^[0-9a-f]{64}$/i;
export const documentKinds = {
 license: 'Licence sportive', diplome_grade: 'Diplôme de grade', diplome_medaille: 'Diplôme de médaille',
 attestation_participation: 'Attestation de participation', pv_resultats: 'Procès-verbal de résultats',
} as const;
export type Category = 'license'|'document';
type Kind = keyof typeof documentKinds;
export type VerificationInput = {category:Category;reference:string;fingerprint:string;number:string};
type ReceiptBase = {status:'verified';checked_at:string;receipt_id:string;seal:string;current_entitlement_verified:false};
export type PublicDocumentReceipt =
 | {status:'unavailable'|'busy'}
 | (ReceiptBase & {kind:'license';document_state:'issued';period:'not_started'|'within_dates'|'elapsed';version:null})
 | (ReceiptBase & {kind:Exclude<Kind,'license'>;document_state:'current'|'superseded'|'revoked';period:null;version:number});

export function verificationArgs(input:VerificationInput) {
 const {category,reference,fingerprint,number}=input;
 if ((category!=='license'&&category!=='document')||!referencePattern.test(reference.trim())||
  !digestPattern.test(fingerprint.trim())||(category==='license'&&(number.length<1||number.length>120)))
  throw Error('Référence, empreinte ou numéro incomplet.');
 return {p_category:category,p_reference:reference.trim().toLowerCase(),p_fingerprint:fingerprint.trim().toLowerCase(),
  p_number:category==='license'?number:null};
}

export function validatePublicDocumentReceipt(value:unknown):PublicDocumentReceipt {
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Réponse invalide');
 const v=value as Record<string,unknown>;
 if((v.status==='unavailable'||v.status==='busy')&&Object.keys(v).length===1)return {status:v.status};
 const keys=['status','kind','document_state','period','version','checked_at','receipt_id','seal','current_entitlement_verified'];
 if(Object.keys(v).length!==keys.length||!keys.every(k=>Object.hasOwn(v,k))||v.status!=='verified'||
  typeof v.kind!=='string'||!Object.hasOwn(documentKinds,v.kind)||v.current_entitlement_verified!==false||
  typeof v.checked_at!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(v.checked_at)||
  !Number.isFinite(Date.parse(v.checked_at))||typeof v.receipt_id!=='string'||!referencePattern.test(v.receipt_id)||
  typeof v.seal!=='string'||!/^[0-9a-f]{64}$/.test(v.seal))throw Error('Réponse invalide');
 const common={status:'verified' as const,checked_at:v.checked_at,receipt_id:v.receipt_id,seal:v.seal,current_entitlement_verified:false as const};
 if(v.kind==='license'&&v.document_state==='issued'&&v.version===null&&
  (v.period==='not_started'||v.period==='within_dates'||v.period==='elapsed'))
  return {...common,kind:'license',document_state:'issued',period:v.period,version:null};
 if(v.kind!=='license'&&(v.document_state==='current'||v.document_state==='superseded'||v.document_state==='revoked')&&
  v.period===null&&typeof v.version==='number'&&Number.isSafeInteger(v.version)&&v.version>0)
  return {...common,kind:v.kind as Exclude<Kind,'license'>,document_state:v.document_state,period:null,version:v.version};
 throw Error('Réponse invalide');
}

// QR payload only in a fragment. Legacy reference-only QR stays readable, but the
// document's printed fingerprint must be entered before checking. Never send the fragment to a server.
export function parseVerificationFragment(fragment:string, fallback:Category):VerificationInput {
 const empty={category:fallback,reference:'',fingerprint:'',number:''};
 if(fragment.length>300)return empty;
 const params=new URLSearchParams(fragment.replace(/^#/,''));
 if([...params.keys()].some(k=>!['type','ref','token','sha'].includes(k))||
  ['type','ref','token','sha'].some(k=>params.getAll(k).length>1)||
  (params.has('ref')&&params.has('token')))return empty;
 const category=params.get('type')??fallback;
 if(category!=='license'&&category!=='document')return empty;
 const reference=params.get('ref')??params.get('token')??'';
 const fingerprint=params.get('sha')??'';
 if(!referencePattern.test(reference)||(fingerprint&&!digestPattern.test(fingerprint)))return empty;
 return {category,reference:reference.toLowerCase(),fingerprint:fingerprint.toLowerCase(),number:''};
}
export function publicVerificationUrl(origin:string,basePath:string,category:Category,reference:string,fingerprint:string) {
 if(!referencePattern.test(reference)||!digestPattern.test(fingerprint))throw Error('Preuve invalide');
 const url=new URL(basePath.replace(/\/$/,'')+'/verify-documents',origin);
 if(url.origin!==new URL(origin).origin)throw Error('Origine invalide');
 url.hash=new URLSearchParams({type:category,ref:reference.toLowerCase(),sha:fingerprint.toLowerCase()}).toString();
 return url.href;
}

export type LicenseProof={id:string;number:string;from:string;until:string;seal:string};
export function extractLicenseProofs(lineage:unknown):LicenseProof[] {
 if(!lineage||typeof lineage!=='object'||Array.isArray(lineage))return [];
 const rows=(lineage as Record<string,unknown>).season_licenses;
 if(!Array.isArray(rows)||rows.length>100)return [];
 const valid:LicenseProof[]=[];
 for(const row of rows){
  if(!row||typeof row!=='object'||Array.isArray(row))continue;
  const {id,number,from,until,seal}=row as Record<string,unknown>;
  if(Object.keys(row).length!==5||typeof id!=='string'||!referencePattern.test(id)||
   typeof number!=='string'||number.length<1||number.length>120||
   typeof from!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(from)||typeof until!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(until)||from>until||
   typeof seal!=='string'||!digestPattern.test(seal))continue;
  valid.push({id,number,from,until,seal});
 }
 return valid;
}
