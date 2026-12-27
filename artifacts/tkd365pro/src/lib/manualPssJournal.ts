import type { buildManualPssPayload } from './pssManualSubmission';

type ManualPayload = NonNullable<ReturnType<typeof buildManualPssPayload>>;
type JournalStorage = Pick<Storage, 'getItem' | 'setItem'>;
export type ManualPssAttempt = {
  owner: string; id: string; createdAt: string;
  state: 'pending' | 'confirmed' | 'rejected' | 'reviewed';
  payload: ManualPayload;
};
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const integer = (value: unknown, min: number): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= min && value <= 2147483647;
const date = (value: unknown): value is string => typeof value === 'string' && Number.isFinite(Date.parse(value));
export function manualPssJournalKey(owner: string) {
  if (!owner.trim()) throw new Error('Compte de saisie manquant.');
  return 'tkd365-pss-manual-journal-v1:' + encodeURIComponent(owner);
}
// Keep only the verified scope and score fields; never store credentials or arbitrary data.
function checkedPayload(value: unknown): ManualPayload {
  if (!value || typeof value !== 'object') throw new Error('Score local invalide.');
  const p = value as ManualPayload;
  if (!uuid.test(p.competition_id) || !uuid.test(p.match_id) ||
      !integer(p.tatami_number, 1) || !integer(p.round_number, 1) ||
      !date(p.expected_session_version) || p.pss_source !== 'manual' || p.is_active !== true ||
      !integer(p.red_score, 0) || !integer(p.blue_score, 0) || !integer(p.red_gam_jeom, 0) || !integer(p.blue_gam_jeom, 0) ||
      (p.time_remaining_secs !== null && !integer(p.time_remaining_secs, 0))) throw new Error('Score local invalide.');
  return { competition_id: p.competition_id, tatami_number: p.tatami_number, match_id: p.match_id,
    round_number: p.round_number, expected_session_version: p.expected_session_version, pss_source: 'manual', is_active: true,
    red_score: p.red_score, blue_score: p.blue_score, red_gam_jeom: p.red_gam_jeom, blue_gam_jeom: p.blue_gam_jeom,
    time_remaining_secs: p.time_remaining_secs };
}
export function readManualPssAttempt(storage: JournalStorage, owner: string): ManualPssAttempt | null {
  const raw = storage.getItem(manualPssJournalKey(owner));
  if (raw === null) return null;
  try {
    const r = JSON.parse(raw) as ManualPssAttempt;
    if (!r || r.owner !== owner || typeof r.id !== 'string' || !uuid.test(r.id) || !date(r.createdAt) ||
        !['pending','confirmed','rejected','reviewed'].includes(r.state)) throw new Error('Invalid journal');
    return { owner, id: r.id, createdAt: r.createdAt, state: r.state, payload: checkedPayload(r.payload) };
  } catch { throw new Error('Journal PSS illisible : les données locales sont conservées.'); }
}
export function beginManualPssAttempt(storage: JournalStorage, owner: string, id: string, payload: ManualPayload): ManualPssAttempt {
  if (!uuid.test(id)) throw new Error('Identifiant de saisie invalide.');
  if (readManualPssAttempt(storage, owner)?.state === 'pending') throw new Error('Un envoi PSS reste à vérifier.');
  const attempt: ManualPssAttempt = { owner, id, createdAt: new Date().toISOString(), state: 'pending', payload: checkedPayload(payload) };
  storage.setItem(manualPssJournalKey(owner), JSON.stringify(attempt));
  if (readManualPssAttempt(storage, owner)?.id !== id) throw new Error('Le journal a changé dans un autre onglet.');
  return attempt;
}
export function finishManualPssAttempt(storage: JournalStorage, owner: string, id: string, state: Exclude<ManualPssAttempt['state'],'pending'>) {
  if (!['confirmed','rejected','reviewed'].includes(state)) throw new Error('État de journal invalide.');
  const current = readManualPssAttempt(storage, owner);
  if (!current || current.id !== id || current.state !== 'pending') throw new Error('L’envoi à vérifier a changé.');
  const attempt = { ...current, state };
  storage.setItem(manualPssJournalKey(owner), JSON.stringify(attempt));
  return attempt;
}
