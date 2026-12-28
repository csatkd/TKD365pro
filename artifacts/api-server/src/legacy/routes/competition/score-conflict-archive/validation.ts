export interface ScoreConflictArchiveRequest {
  action_id: string;
  competition_id: string;
  pairing_id: string | null;
  discipline: 'kyorugi' | 'poomsae' | 'casse';
  score_payload: Record<string, unknown> | unknown[];
  pairing_snapshot: Record<string, unknown> | null;
  verified: true;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_SCORE_BYTES = 64 * 1024;
const MAX_PAIRING_BYTES = 24 * 1024;

function isJsonObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function jsonSize(value: unknown): number {
  return new TextEncoder().encode(JSON.stringify(value)).length;
}

export function validateScoreConflictArchiveRequest(
  value: unknown,
): { data: ScoreConflictArchiveRequest; error: null } | { data: null; error: string } {
  if (!isJsonObject(value)) return { data: null, error: 'Corps de requête invalide.' };
  if (Object.keys(value).some((key) => ![
    'action_id', 'competition_id', 'pairing_id', 'discipline', 'score_payload', 'pairing_snapshot', 'verified',
  ].includes(key))) {
    return { data: null, error: 'Le corps contient des champs inconnus.' };
  }

  const {
    action_id,
    competition_id,
    pairing_id,
    discipline,
    score_payload,
    pairing_snapshot,
    verified,
  } = value;

  if (typeof action_id !== 'string' || !UUID_PATTERN.test(action_id)) {
    return { data: null, error: 'Identifiant de score invalide.' };
  }
  if (typeof competition_id !== 'string' || !UUID_PATTERN.test(competition_id)) {
    return { data: null, error: 'Identifiant de compétition invalide.' };
  }
  if (pairing_id !== null && (typeof pairing_id !== 'string' || !UUID_PATTERN.test(pairing_id))) {
    return { data: null, error: 'Identifiant de combat invalide.' };
  }
  if (!['kyorugi', 'poomsae', 'casse'].includes(String(discipline))) {
    return { data: null, error: 'Discipline invalide.' };
  }
  if ((!isJsonObject(score_payload) && !Array.isArray(score_payload)) || jsonSize(score_payload) > MAX_SCORE_BYTES) {
    return { data: null, error: 'Le score est absent ou dépasse la taille autorisée.' };
  }
  if (
    (pairing_snapshot !== null && !isJsonObject(pairing_snapshot))
    || (pairing_snapshot !== null && jsonSize(pairing_snapshot) > MAX_PAIRING_BYTES)
  ) {
    return { data: null, error: 'Les informations du combat sont invalides ou trop volumineuses.' };
  }
  if (pairing_id && (
    pairing_snapshot === null
    || pairing_snapshot.id !== pairing_id
    || pairing_snapshot.competition_id !== competition_id
  )) {
    return { data: null, error: 'Le score et le combat ne correspondent pas.' };
  }
  if (!pairing_id && pairing_snapshot !== null) {
    return { data: null, error: 'Un score sans combat ne doit pas contenir de combat de référence.' };
  }
  if (verified !== true) {
    return { data: null, error: 'La confirmation de vérification du résultat officiel est requise.' };
  }

  return {
    data: {
      action_id,
      competition_id,
      pairing_id,
      discipline: discipline as ScoreConflictArchiveRequest['discipline'],
      score_payload: score_payload as ScoreConflictArchiveRequest['score_payload'],
      pairing_snapshot: pairing_snapshot as ScoreConflictArchiveRequest['pairing_snapshot'],
      verified: true,
    },
    error: null,
  };
}
