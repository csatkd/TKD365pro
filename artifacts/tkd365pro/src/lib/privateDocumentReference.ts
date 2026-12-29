// The stored value is a locator, never an authorization decision.
// Storage policies remain the authority; no public URL fallback is permitted.
export const PRIVATE_BUCKETS = ['athlete-files', 'athlete-documents', 'athlete-certificates', 'club-registration-docs', 'id-photos'] as const;
export type PrivateBucket = typeof PRIVATE_BUCKETS[number];
export type PrivateReference = { bucket: PrivateBucket; key: string };
export const SIGNED_DOCUMENT_SECONDS = 120;
const invalid = () => new Error('Référence documentaire invalide.');
const denied = () => new Error('Document indisponible ou accès non autorisé.');

function safeKey(raw: string): string {
  if (!raw || raw.length > 4096) throw invalid();
  const parts = raw.split('/').map(part => {
    let decoded: string;
    try { decoded = decodeURIComponent(part); } catch { throw invalid(); }
    if (!decoded || decoded === '.' || decoded === '..' || /[\\/%?#\u0000-\u001f\u007f]/.test(decoded)) throw invalid();
    return decoded;
  });
  const key = parts.join('/');
  if (key.length > 1024) throw invalid();
  return key;
}

function checkedBucket(bucket: string, allowed: readonly PrivateBucket[]): PrivateBucket {
  if (!allowed.includes(bucket as PrivateBucket)) throw invalid();
  return bucket as PrivateBucket;
}

function storageOrigin(origin: string): string {
  const url = new URL(origin);
  if (url.username || url.password || (url.protocol !== 'https:' &&
    !(url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)))) throw invalid();
  return url.origin;
}

function encodedKey(key: string): string {
  return key.split('/').map(encodeURIComponent).join('/');
}

export function makePrivateReference(bucket: PrivateBucket, key: string): string {
  const encoded = encodedKey(key);
  safeKey(encoded);
  checkedBucket(bucket, PRIVATE_BUCKETS);
  return `storage://${bucket}/${encoded}`;
}

// Legacy URLs (including expired signatures) are parsed for their object key only.
// Inspect the raw path BEFORE URL parsing can normalize dot segments.
export function parsePrivateReference(value: string, allowed: readonly PrivateBucket[], origin: string): PrivateReference {
  const canonical = /^storage:\/\/([^/]+)\/([^?#]+)$/.exec(value);
  if (canonical) return { bucket: checkedBucket(canonical[1], allowed), key: safeKey(canonical[2]) };
  const legacy = /^(https?:\/\/[^/]+)\/storage\/v1\/object\/(public|sign)\/([^/]+)\/([^?#]+)(?:\?[^#]*)?$/.exec(value);
  if (!legacy || /[\\\u0000-\u001f\u007f]/.test(value)) throw invalid();
  const url = new URL(value);
  if (url.origin !== storageOrigin(origin) || url.username || url.password || url.hash) throw invalid();
  return { bucket: checkedBucket(legacy[3], allowed), key: safeKey(legacy[4]) };
}

// Keep the historical database URL shape where other consumers still need it.
// This value must never be used as a download or photo source in migrated views.
export function legacyDocumentLocator(bucket: PrivateBucket, key: string, origin: string): string {
  const reference = makePrivateReference(bucket, key);
  return storageOrigin(origin) + '/storage/v1/object/public/' + reference.slice('storage://'.length);
}

export function isPrivateImageReference(value: string): boolean {
  if (value.startsWith('storage://')) return true;
  const candidate = /\/storage\/v1\/(?:object\/(?:public|sign)|render\/image\/(?:public|sign))\/([^/]+)\/([^?#]+)/i.exec(value);
  if (!candidate) return false;
  const bucket = candidate[1];
  // Organization logos retain their existing public media workflow.
  if (bucket === 'id-photos' && /^(club|league|federation)-logos\//.test(candidate[2])) return false;
  return PRIVATE_BUCKETS.includes(bucket as PrivateBucket);
}

type SigningClient = {
  auth: { getSession(): Promise<{ data: { session: unknown }; error: unknown }> };
  storage: { from(bucket: string): { createSignedUrl(key: string, seconds: number): Promise<{ data: { signedUrl: string } | null; error: unknown }> } };
};

export async function signPrivateReference(client: SigningClient, value: string, allowed: readonly PrivateBucket[], origin: string, online = true): Promise<string> {
  const ref = parsePrivateReference(value, allowed, origin);
  if (!online) throw new Error('Connectez-vous à Internet pour accéder à ce document.');
  const { data: session, error: sessionError } = await client.auth.getSession();
  if (sessionError || !session.session) throw denied();
  const { data, error } = await client.storage.from(ref.bucket).createSignedUrl(ref.key, SIGNED_DOCUMENT_SECONDS);
  if (error || !data?.signedUrl) throw denied();
  const signed = parsePrivateReference(data.signedUrl, [ref.bucket], origin);
  const url = new URL(data.signedUrl);
  if (!url.pathname.startsWith('/storage/v1/object/sign/') || signed.key !== ref.key ||
      !url.searchParams.get('token') || url.searchParams.getAll('token').length !== 1) throw denied();
  return data.signedUrl;
}

export async function fetchPrivateBlob(client: SigningClient, value: string, allowed: readonly PrivateBucket[], origin: string, online: boolean, request: typeof fetch = fetch): Promise<Blob> {
  const signed = await signPrivateReference(client, value, allowed, origin, online);
  const result = await request(signed, { cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error' });
  if (!result.ok) throw denied();
  return result.blob();
}

const FORMATS: Record<string, { mime: string[]; signature: (b: Uint8Array) => boolean }> = {};
const begins = (b: Uint8Array, values: number[]) => values.every((v, i) => b[i] === v);
const ascii = (b: Uint8Array, start: number, value: string) => begins(b.slice(start), Array.from(value, c => c.charCodeAt(0)));
FORMATS.jpg = FORMATS.jpeg = { mime: ['image/jpeg'], signature: b => begins(b, [255,216,255]) };
FORMATS.png = { mime: ['image/png'], signature: b => begins(b, [137,80,78,71,13,10,26,10]) };
FORMATS.webp = { mime: ['image/webp'], signature: b => ascii(b, 0, 'RIFF') && ascii(b, 8, 'WEBP') };
FORMATS.gif = { mime: ['image/gif'], signature: b => ascii(b, 0, 'GIF87a') || ascii(b, 0, 'GIF89a') };
FORMATS.pdf = { mime: ['application/pdf'], signature: b => ascii(b, 0, '%PDF-') };
FORMATS.tif = FORMATS.tiff = { mime: ['image/tiff'], signature: b => begins(b, [73,73,42,0]) || begins(b, [77,77,0,42]) };
FORMATS.doc = { mime: ['application/msword'], signature: b => begins(b, [208,207,17,224,161,177,26,225]) };
FORMATS.xls = { mime: ['application/vnd.ms-excel'], signature: FORMATS.doc.signature };
FORMATS.xlsx = { mime: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'], signature: b => begins(b, [80,75,3,4]) };
FORMATS.docx = { mime: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'], signature: b => begins(b, [80,75,3,4]) };

export async function validateDocumentFile(file: File, kind: 'photo' | 'certificate' | 'club'): Promise<string> {
  const extension = file.name.split('.').pop()?.toLowerCase() || '';
  const photos = ['jpg', 'jpeg', 'png', 'webp', 'gif'];
  const allowed = kind === 'photo' ? photos : kind === 'certificate' ? [...photos, 'pdf'] : [...photos, 'pdf', 'tif', 'tiff', 'doc', 'docx', 'xls', 'xlsx'];
  const limit = (kind === 'photo' ? 5 : kind === 'certificate' ? 10 : 50) * 1024 * 1024;
  if (file.size <= 0 || file.size > limit) throw new Error('Taille de fichier non autorisée.');
  const format = allowed.includes(extension) ? FORMATS[extension] : undefined;
  if (!format || !format.mime.includes(file.type.toLowerCase()) ||
      !format.signature(new Uint8Array(await file.slice(0, 16).arrayBuffer()))) {
    throw new Error('Format de fichier non autorisé ou contenu incompatible.');
  }
  return extension;
}
