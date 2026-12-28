export const documentBuckets = ['athlete-certificates','athlete-files','athlete-documents','club-registration-docs'] as const;
export type RequestDocument = { bucket: typeof documentBuckets[number]; path: string; action: 'read' | 'delete' | 'inspect' };
export function validateDocumentRequest(input: unknown): RequestDocument | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const v = input as Record<string,unknown>;
  if (Object.keys(v).some(k => !['bucket','path','action'].includes(k))) return null;
  if (typeof v.bucket !== 'string' || !documentBuckets.includes(v.bucket as RequestDocument['bucket'])) return null;
  if (typeof v.path !== 'string' || !v.path || v.path.length > 1000 || /[\\?#%\u0000-\u001f\u007f]/.test(v.path) ||
      v.path.split('/').some(p => !p || p === '.' || p === '..')) return null;
  if (v.action !== 'read' && v.action !== 'delete' && v.action !== 'inspect') return null;
  return {bucket:v.bucket as RequestDocument['bucket'],path:v.path,action:v.action};
}
