/**
 * Normalize a person's name for display and persistence.
 * Keep spacing exactly as entered; only convert letters to uppercase.
 */
export function uppercasePersonName(value: string | null | undefined): string {
  return value?.toLocaleUpperCase('fr-CI') ?? '';
}

const PERSON_NAME_KEYS = new Set([
  'full_name',
  'firstname',
  'first_name',
  'given_name',
  'lastname',
  'last_name',
  'family_name',
  'surname',
  'prenom',
  'prénom',
  'fullname',
  'athlete_name',
  'athlete_full_name',
  'official_name',
  'official_full_name',
  'referee_name',
  'referee_full_name',
  'arbiter_name',
  'arbitre_name',
  'judge_name',
  'person_name',
  'coach_name',
  'member_name',
  'staff_name',
  'trainer_name',
  'instructor_name',
  'examiner_name',
  'evaluator_name',
  'candidate_name',
  'applicant_name',
  'contact_name',
  'affected_athlete_name',
  'opponent_athlete_name',
]);

const PERSON_TABLE_PATH = /\/(?:athletes|athlete_profiles|arbiters|referees|judges|judge_profiles|officials|official_profiles|user_profiles|profiles|federation_staff|staff|staff_members|staff_profiles|coaches|club_members|members|public_registrations|event_registrations|competition_public_entries|belt_exam_candidates)(?:\/|$)/i;

const PERSON_RELATION_KEYS = new Set([
  'athlete',
  'arbiter',
  'arbitre',
  'coach',
  'examiner',
  'instructor',
  'judge',
  'member',
  'official',
  'person',
  'profile',
  'referee',
  'staff',
  'trainer',
  'user',
  'user_profile',
]);

export function shouldFormatPersonNamesForRequest(requestUrl: string): boolean {
  const url = new URL(
    requestUrl,
    typeof window === 'undefined' ? 'http://localhost' : window.location.origin,
  );
  if (/\/(?:rest\/v1\/rpc\/|api\/)/i.test(url.pathname)) return true;
  if (PERSON_TABLE_PATH.test(url.pathname)) return true;

  const selection = url.searchParams.get('select') ?? '';
  const hasPersonNameField = [...PERSON_NAME_KEYS].some((key) =>
    new RegExp(`(?:^|[^a-z0-9_])${key}(?:$|[^a-z0-9_])`, 'i').test(selection),
  );
  const hasPersonRelation = [...PERSON_RELATION_KEYS].some((key) =>
    new RegExp(`(?:^|[^a-z0-9_])${key}\\s*:`, 'i').test(selection),
  );
  return hasPersonNameField || hasPersonRelation;
}

/**
 * Uppercase names in fetched person records for display without changing stored
 * values. Generic `name` fields are restricted to person rows and person joins.
 */
export function uppercasePersonNamesForDisplay(value: unknown, requestUrl: string): unknown {
  const path = new URL(requestUrl, typeof window === 'undefined' ? 'http://localhost' : window.location.origin).pathname;
  const personTable = PERSON_TABLE_PATH.test(path);
  const normalize = (entry: unknown, personRecord = false): unknown => {
    if (Array.isArray(entry)) return entry.map((item) => normalize(item, personTable));
    if (!entry || typeof entry !== 'object') return entry;

    return Object.fromEntries(
      Object.entries(entry).map(([key, fieldValue]) => {
        const normalizedKey = key
          .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
          .replace(/[-\s]/g, '_')
          .toLowerCase();
        if (typeof fieldValue === 'string' && (
          PERSON_NAME_KEYS.has(normalizedKey) ||
          (personRecord && ['name', 'nom', 'prénom', 'prenom'].includes(normalizedKey))
        )) {
          return [key, uppercasePersonName(fieldValue)];
        }
        return [key, normalize(fieldValue, PERSON_RELATION_KEYS.has(normalizedKey))];
      }),
    );
  };

  return normalize(value, personTable);
}

/**
 * Normalize person-name fields in a JSON write payload at the shared request
 * boundary. Generic `name` fields are changed only for known people tables,
 * so club, league, event, and competition names keep their original casing.
 */
export function uppercasePersonNamesInPayload(value: unknown, requestUrl: string): unknown {
  const path = new URL(requestUrl, typeof window === 'undefined' ? 'http://localhost' : window.location.origin).pathname;
  const personTable = PERSON_TABLE_PATH.test(path);
  const normalize = (entry: unknown): unknown => {
    if (Array.isArray(entry)) return entry.map(normalize);
    if (!entry || typeof entry !== 'object') return entry;

    return Object.fromEntries(
      Object.entries(entry).map(([key, fieldValue]) => {
        const normalizedKey = key
          .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
          .replace(/[-\s]/g, '_')
          .toLowerCase();
        if (typeof fieldValue === 'string' && (
          PERSON_NAME_KEYS.has(normalizedKey) ||
          (personTable && ['name', 'nom', 'prénom', 'prenom'].includes(normalizedKey))
        )) {
          return [key, uppercasePersonName(fieldValue)];
        }
        return [key, normalize(fieldValue)];
      }),
    );
  };
  return normalize(value);
}
