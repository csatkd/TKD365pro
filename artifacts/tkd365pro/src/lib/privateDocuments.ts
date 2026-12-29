import { createClient } from '@/lib/supabase/client';
import { fetchPrivateBlob, legacyDocumentLocator, type PrivateBucket } from '@/lib/privateDocumentReference';

export function documentLocator(bucket: PrivateBucket, key: string): string {
  return legacyDocumentLocator(bucket, key, import.meta.env.VITE_SUPABASE_URL);
}

export async function readDocumentBlob(value: string, buckets: readonly PrivateBucket[]): Promise<Blob> {
  const client = createClient();
  const { data: before } = await client.auth.getSession();
  if (!before.session) throw new Error('Session requise.');
  const blob = await fetchPrivateBlob(client, value, buckets, import.meta.env.VITE_SUPABASE_URL, navigator.onLine);
  const { data: after } = await client.auth.getSession();
  if (!navigator.onLine || after.session?.user.id !== before.session.user.id) throw new Error('Session ou connexion modifiée.');
  return blob;
}

export async function downloadDocument(value: string, buckets: readonly PrivateBucket[], name: string): Promise<void> {
  const blob = await readDocumentBlob(value, buckets);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name.replace(/[\\/\u0000-\u001f\u007f]/g, '_').slice(0, 180) || 'document';
  document.body.appendChild(link);
  try { link.click(); }
  finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }
}
