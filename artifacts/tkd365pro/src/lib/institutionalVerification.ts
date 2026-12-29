export const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const kinds = { diplome_medaille: 'Diplôme de médaille', attestation_participation: 'Attestation de participation', pv_resultats: 'Procès-verbal de résultats' } as const;
export const statuses = { current: 'Valide au moment du contrôle', superseded: 'Remplacé — historique', revoked: 'Révoqué', pending: 'En attente de validation', unavailable: 'Vérification indisponible', not_found: 'Référence inconnue' } as const;
export type Kind = keyof typeof kinds;
export type Status = keyof typeof statuses;
export const verificationKinds={...kinds,diplome_grade:'Diplôme de grade'} as const;
export type Verification = { status: 'unavailable' | 'not_found' } | { status: 'current' | 'superseded' | 'revoked'; kind: keyof typeof verificationKinds; version: number; fingerprint: string };
export function validateVerification(value: unknown): Verification {
  if (!value || typeof value !== 'object') throw Error('Réponse invalide');
  const v = value as Record<string, unknown>;
  if (v.status === 'unavailable' || v.status === 'not_found') {
    if (Object.keys(v).length !== 1) throw Error('Réponse invalide');
    return { status: v.status };
  }
  if (Object.keys(v).length !== 4 || !['current','superseded','revoked'].includes(String(v.status)) || !Object.hasOwn(verificationKinds,String(v.kind)) ||
      !Number.isSafeInteger(v.version) || Number(v.version) < 1 || typeof v.fingerprint !== 'string' || !/^[0-9a-f]{64}$/.test(v.fingerprint)) throw Error('Réponse invalide');
  return { status: v.status as 'current'|'superseded'|'revoked', kind: v.kind as keyof typeof verificationKinds, version: Number(v.version), fingerprint: v.fingerprint };
}
export function verificationUrl(origin: string, token: string) {
  if (!uuidPattern.test(token)) throw Error('Référence invalide');
  return new URL('/verify-institutional#token='+token,origin).href;
}
