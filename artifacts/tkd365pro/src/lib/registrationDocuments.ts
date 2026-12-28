import type { SupabaseClient } from '@supabase/supabase-js';
import { documentReference, fileExtension, parseDocumentReference, type RegistrationDocumentBucket } from './registrationDocumentReference';

export { documentReference };

const projectUrl = () => import.meta.env.VITE_SUPABASE_URL ?? '';

export async function uploadRegistrationDocument(client: SupabaseClient, bucket: RegistrationDocumentBucket, folder: string, file: File) {
  const path = folder + '/' + crypto.randomUUID() + '.' + fileExtension(file, bucket === 'club-registration-docs');
  const reference = documentReference(bucket, path);
  const { error } = await client.storage.from(bucket).upload(path, file, { upsert: false, contentType: file.type, cacheControl: '0' });
  if (error) throw new Error('Téléversement refusé ou indisponible');
  return { path, reference };
}

async function requestDocument(client: SupabaseClient, bucket: RegistrationDocumentBucket, path: string, action: 'read' | 'delete') {
  const session = await client.auth.getSession();
  const token = session.data.session?.access_token;
  if (!token) throw new Error('Session requise.');
  const response = await fetch('/api/documents/access', {
    method:'POST', headers:{'Content-Type':'application/json','Authorization':`Bearer ${token}`},
    body:JSON.stringify({bucket,path,action}), cache:'no-store', credentials:'same-origin', referrerPolicy:'no-referrer',
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || result?.success !== true) throw new Error('Accès documentaire refusé ou indisponible.');
  return result;
}

export async function resolveRegistrationDocument(client: SupabaseClient, reference: string): Promise<string> {
  const parsed = parseDocumentReference(reference, projectUrl());
  if (!parsed) throw new Error('Référence non reconnue : demandez sa régularisation.');
  const { bucket, path } = parsed;
  const result = await requestDocument(client,bucket,path,'read');
  if (typeof result.url !== 'string') throw Error('Accès non confirmé');
  const signed = new URL(result.url);
  if (signed.origin !== new URL(projectUrl()).origin || signed.protocol !== 'https:' ||
      !signed.pathname.startsWith('/storage/v1/object/sign/')) throw Error('URL de consultation invalide');
  return signed.href;
}

export async function deleteRegistrationDocument(client: SupabaseClient, bucket: RegistrationDocumentBucket, path: string) {
  documentReference(bucket, path);
  await requestDocument(client,bucket,path,'delete');
}
