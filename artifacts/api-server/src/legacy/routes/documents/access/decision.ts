import type { RequestDocument } from './validation';

type DocumentAccessDependencies = {
  verifySession: (token: string) => Promise<boolean>;
  isConfigured: () => boolean;
  authorize: (input: RequestDocument) => Promise<boolean>;
  sign: (input: RequestDocument, seconds: 60) => Promise<string | null>;
  remove: (input: RequestDocument) => Promise<boolean>;
};

type Decision = { status: number; body: { success: boolean; error?: string; url?: string } };
const fail = (status: number, error: string): Decision => ({ status, body: { success: false, error } });

/** Fail closed. Privileged operations are unreachable before a recorded grant. */
export async function decideDocumentAccess(
  input: RequestDocument, token: string, deps: DocumentAccessDependencies,
): Promise<Decision> {
  try {
    if (!await deps.verifySession(token)) return fail(401,'Session requise.');
    if (!deps.isConfigured()) return fail(503,'Service documentaire non configuré.');
    if (!await deps.authorize(input)) return fail(403,'Accès documentaire refusé.');
    if (input.action === 'delete') {
      if (!await deps.remove(input)) return fail(409,'Suppression non confirmée.');
      return {status:200,body:{success:true}};
    }
    const url = await deps.sign(input,60);
    if (!url) return fail(404,'Document indisponible.');
    return {status:200,body:{success:true,url}};
  } catch {
    // Do not disclose provider errors, private paths, JWTs or signed URLs.
    return fail(503,'Service documentaire indisponible.');
  }
}
