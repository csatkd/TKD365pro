import type { SupabaseClient } from '@supabase/supabase-js';
import { requestWithDocumentRetry } from './documentRequestPolicy';
import { documentReference, fileExtension, parseDocumentReference, type RegistrationDocumentBucket } from './registrationDocumentReference';

export { documentReference };

const projectUrl=()=>import.meta.env.VITE_SUPABASE_URL??'';
const supportedTypes=new Set(['application/pdf','image/jpeg','image/png','image/webp','image/tiff','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document']);

async function requestDocument(client: SupabaseClient,bucket:RegistrationDocumentBucket,path:string,action:'read'|'delete'|'inspect',signal?:AbortSignal) {
  const initial=(await client.auth.getSession()).data.session;
  if(!initial?.access_token||!initial.user?.id)throw Error('Session requise.');
  const response=await requestWithDocumentRetry(action,async()=>{
    signal?.throwIfAborted();
    const session=(await client.auth.getSession()).data.session;
    if(!session?.access_token||session.user?.id!==initial.user.id)throw Error('Session modifiée.');
    return fetch('/api/documents/access',{
      method:'POST',headers:{'Content-Type':'application/json','Authorization':`Bearer ${session.access_token}`},
      body:JSON.stringify({bucket,path,action}),cache:'no-store',credentials:'same-origin',referrerPolicy:'no-referrer',redirect:'error',signal,
    });
  },signal);
  if(!response.ok)throw Error(response.status===422?'Pièce isolée : déposez une nouvelle pièce conforme.':response.status===429?'Service documentaire occupé. Réessayez dans quelques instants.':'Accès ou contrôle documentaire indisponible.');
  if(action==='read')return response;
  const result=await response.json().catch(()=>null);
  if(result?.success!==true)throw Error('Contrôle documentaire non confirmé.');
  return response;
}

export async function uploadRegistrationDocument(client: SupabaseClient,bucket:RegistrationDocumentBucket,folder:string,file:File) {
  const path=folder+'/'+crypto.randomUUID()+'.'+fileExtension(file,bucket==='club-registration-docs');
  const reference=documentReference(bucket,path);
  const {error}=await client.storage.from(bucket).upload(path,file,{upsert:false,contentType:file.type,cacheControl:'0'});
  if(error)throw Error('Téléversement refusé ou indisponible');
  // Never attach an uninspected upload to a new dossier through this UI.
  // Failed uploads remain private for controlled review; no silent rollback/delete.
  await requestDocument(client,bucket,path,'inspect');
  return {path,reference};
}

/** Return only a local, transient Blob URL. Caller must revoke it after use. */
export async function resolveRegistrationDocument(client:SupabaseClient,reference:string,signal?:AbortSignal):Promise<string> {
  const parsed=parseDocumentReference(reference,projectUrl());
  if(!parsed)throw Error('Référence non reconnue : demandez sa régularisation.');
  const {bucket,path}=parsed;
  const response=await requestDocument(client,bucket,path,'read',signal);
  const type=response.headers.get('content-type')??'';
  if(response.headers.get('X-TKD365-Document')!=='inspected'||!supportedTypes.has(type))throw Error('Contrôle documentaire non confirmé.');
  const blob=await response.blob();
  signal?.throwIfAborted();
  if(!blob.size||blob.size>(bucket==='club-registration-docs'?50:10)*1024*1024)throw Error('Pièce hors limite.');
  return URL.createObjectURL(blob);
}

export async function deleteRegistrationDocument(client:SupabaseClient,bucket:RegistrationDocumentBucket,path:string) {
  documentReference(bucket,path);
  await requestDocument(client,bucket,path,'delete');
}
