// Persistent references intentionally contain neither public URLs nor access tokens.
export const DOCUMENT_BUCKETS = ['athlete-certificates', 'athlete-files', 'athlete-documents', 'club-registration-docs'] as const;
export type RegistrationDocumentBucket = typeof DOCUMENT_BUCKETS[number];
export type DocumentReference = { bucket: RegistrationDocumentBucket; path: string };
export const DOCUMENT_ACCESS_SECONDS = 60;

function validPath(path: string): boolean {
  return !!path && path.length <= 1000 && !/[\\?#%\u0000-\u001f\u007f]/.test(path)
    && path.split('/').every(segment => segment && segment !== '.' && segment !== '..');
}

export function documentReference(bucket: RegistrationDocumentBucket, path: string): string {
  if (!DOCUMENT_BUCKETS.includes(bucket) || !validPath(path)) throw new Error('Référence documentaire invalide');
  return 'tkd-doc:' + bucket + '/' + path;
}

export function parseDocumentReference(reference: string, projectUrl: string): DocumentReference | null {
  try {
    let value: string;
    if (reference.startsWith('tkd-doc:')) value = reference.slice(8);
    else {
      const url = new URL(reference);
      if (url.origin !== new URL(projectUrl).origin || url.username || url.password || url.protocol !== 'https:') return null;
      const match = url.pathname.match(/^\/storage\/v1\/object\/(?:public|sign|authenticated)\/(.+)$/);
      if (!match) return null;
      // Decode segment by segment, rejecting encoded slashes and traversal.
      value = match[1].split('/').map(segment => {
        const decoded = decodeURIComponent(segment);
        if (decoded.includes('/') || !validPath(decoded)) throw Error('Invalid segment');
        return decoded;
      }).join('/');
    }
    const slash = value.indexOf('/');
    const bucket = value.slice(0, slash) as RegistrationDocumentBucket;
    const path = value.slice(slash + 1);
    return slash > 0 && DOCUMENT_BUCKETS.includes(bucket) && validPath(path) ? { bucket, path } : null;
  } catch { return null; }
}

export function fileExtension(file: Pick<File, 'type' | 'size'>, club = false): string {
  const types: Record<string, string> = {
    'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp',
    ...(club ? { 'image/tiff': 'tiff', 'application/msword': 'doc', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx' } : {}),
  };
  const extension = types[file.type];
  if (!extension || file.size <= 0 || file.size > (club ? 50 : 10) * 1024 * 1024) throw Error('Format ou taille de fichier non autorisé');
  return extension;
}
