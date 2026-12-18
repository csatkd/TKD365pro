export type CompetitionDayDiscipline = 'kyorugi' | 'poomsae' | 'casse';
export type CompetitionDayMatchStatus = 'scheduled' | 'in_progress' | 'completed' | 'cancelled';
export type CompetitionDayCheckinStatus = 'checked_in' | 'absent' | 'pending' | 'withdrawn';
export type CompetitionDayRegistrationSource = 'athlete_competition_entries' | 'kyorugi_registrations';

export interface CompetitionDayParticipant {
  id: string;
  registration_source: CompetitionDayRegistrationSource;
  athlete_id?: string;
  category_id?: string;
  name: string;
  club: string;
  belt_grade: string;
  gender: 'H' | 'F';
  age_category: string;
  category: string;
  discipline: CompetitionDayDiscipline;
  weight?: number;
  license_no?: string;
  checkin_status: CompetitionDayCheckinStatus;
  checkin_time?: string;
  attendance_record_exists?: boolean;
  server_checkin_status?: string | null;
  server_marked_at?: string | null;
}

export interface CompetitionDayMatch {
  id: string;
  round_name: string;
  match_number: number;
  tatami?: number;
  red_name: string;
  red_club: string;
  red_score: number;
  red_penalties: number;
  blue_name: string;
  blue_club: string;
  blue_score: number;
  blue_penalties: number;
  winner_side: 'red' | 'blue' | null;
  win_method: string;
  match_status: CompetitionDayMatchStatus;
  discipline: CompetitionDayDiscipline;
  category: string;
}

export interface CompetitionDayScheduledSlot {
  id: string;
  category_name: string;
  discipline: CompetitionDayDiscipline | null;
  match_id: string;
  red_athlete: string;
  blue_athlete: string;
  round_name: string;
  tatami_number: number;
  scheduled_time: string;
  duration_minutes: number;
  slot_status: CompetitionDayMatchStatus;
}

interface CategoryMeta {
  id?: string | null;
  name?: string | null;
  comp_type?: string | null;
  gender?: string | null;
  age_group?: string | null;
  weight_label?: string | null;
  weight_class?: string | null;
}

function asRecord(value: unknown): Record<string, any> {
  if (Array.isArray(value)) return (value[0] ?? {}) as Record<string, any>;
  return (value ?? {}) as Record<string, any>;
}

function normalizeText(value: unknown): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function normalizeCompetitionDiscipline(value: unknown): CompetitionDayDiscipline | undefined {
  const text = normalizeText(value);
  if (text.includes('poom')) return 'poomsae';
  if (text.includes('cass') || text.includes('break')) return 'casse';
  if (text.includes('kyorugi') || text.includes('combat') || text.includes('spar')) return 'kyorugi';
  return undefined;
}

function normalizeMatchStatus(value: unknown): CompetitionDayMatchStatus {
  const status = normalizeText(value);
  if (status === 'completed') return 'completed';
  if (status === 'cancelled' || status === 'canceled') return 'cancelled';
  if (status === 'in_progress' || status === 'paused') return 'in_progress';
  return 'scheduled';
}

function participantIdentity(participant: CompetitionDayParticipant): string {
  return participant.athlete_id
    || normalizeText(participant.license_no)
    || `${normalizeText(participant.name)}|${normalizeText(participant.club)}`;
}

function sameRosterEntry(a: CompetitionDayParticipant, b: CompetitionDayParticipant): boolean {
  if (participantIdentity(a) !== participantIdentity(b) || a.discipline !== b.discipline) return false;
  if (a.category_id && b.category_id) return a.category_id === b.category_id;
  const aCategory = normalizeText(a.category);
  const bCategory = normalizeText(b.category);
  return !aCategory || !bCategory || aCategory === bCategory || aCategory.includes(bCategory) || bCategory.includes(aCategory);
}

function toParticipant(
  source: Record<string, any>,
  categoriesById: Map<string, CategoryMeta>,
  defaultDiscipline?: CompetitionDayDiscipline,
): CompetitionDayParticipant | null {
  const athlete = asRecord(source.athlete);
  const categoryMeta = categoriesById.get(String(source.category_id ?? ''));
  const name = String(source.athlete_name ?? athlete.name ?? '').trim();
  if (!name) return null;

  const discipline = normalizeCompetitionDiscipline(source.discipline)
    ?? normalizeCompetitionDiscipline(categoryMeta?.comp_type)
    ?? normalizeCompetitionDiscipline(source.competition_type)
    ?? defaultDiscipline;
  if (!discipline) return null;

  const entryStatus = normalizeText(source.entry_status ?? source.registration_status);
  const approvalStatus = normalizeText(source.admin_approval_status);
  const isWithdrawn = ['withdrawn', 'rejected', 'cancelled', 'canceled'].includes(entryStatus)
    || ['rejected', 'withdrawn', 'cancelled', 'canceled'].includes(approvalStatus);
  const rawWeight = Number.parseFloat(String(athlete.weight ?? ''));
  const category = String(
    source.category_name
      ?? source.weight_category
      ?? categoryMeta?.name
      ?? source.category
      ?? categoryMeta?.weight_label
      ?? categoryMeta?.weight_class
      ?? '',
  );

  return {
    id: String(source.id),
    registration_source: source.registration_source === 'kyorugi_registrations'
      ? 'kyorugi_registrations'
      : 'athlete_competition_entries',
    athlete_id: source.athlete_id ? String(source.athlete_id) : undefined,
    category_id: source.category_id ? String(source.category_id) : undefined,
    name,
    club: String(source.club_name ?? athlete.club ?? ''),
    belt_grade: String(source.belt_grade ?? athlete.belt ?? source.belt_category ?? ''),
    gender: normalizeText(categoryMeta?.gender ?? athlete.gender ?? source.athlete_gender) === 'f' ? 'F' : 'H',
    age_category: String(source.age_category ?? categoryMeta?.age_group ?? source.category ?? ''),
    category,
    discipline,
    weight: Number.isFinite(rawWeight) ? rawWeight : undefined,
    license_no: String(source.athlete_license ?? athlete.license_no ?? ''),
    checkin_status: isWithdrawn ? 'withdrawn' : 'pending',
  };
}

export function mapCompetitionDayParticipants({
  entries,
  kyorugiRegistrations,
  categories,
  attendanceRecords,
  defaultDiscipline,
}: {
  entries: Record<string, any>[];
  kyorugiRegistrations: Record<string, any>[];
  categories: CategoryMeta[];
  attendanceRecords: Record<string, any>[];
  defaultDiscipline?: CompetitionDayDiscipline;
}): CompetitionDayParticipant[] {
  const categoriesById = new Map(
    categories.filter((category) => category.id).map((category) => [String(category.id), category]),
  );
  const participants: CompetitionDayParticipant[] = [];

  for (const row of entries) {
    const participant = toParticipant({
      ...row,
      registration_source: 'athlete_competition_entries',
    }, categoriesById, defaultDiscipline);
    if (!participant) continue;
    const duplicate = participants.find((item) => sameRosterEntry(item, participant));
    if (duplicate) continue;
    participants.push(participant);
  }

  for (const row of kyorugiRegistrations) {
    const participant = toParticipant({
      ...row,
      discipline: 'kyorugi',
      category: row.weight_category,
      registration_source: 'kyorugi_registrations',
    }, categoriesById, 'kyorugi');
    if (!participant) continue;
    const duplicate = participants.find((item) => sameRosterEntry(item, participant));
    if (duplicate) {
      if (participant.checkin_status === 'withdrawn') duplicate.checkin_status = 'withdrawn';
      continue;
    }
    participants.push(participant);
  }

  const attendanceByRegistration = new Map<string, Record<string, any>>();
  for (const record of attendanceRecords) {
    const registrationId = record.entry_id ?? record.kyorugi_registration_id;
    if (!registrationId || !record.discipline) continue;
    const source = record.entry_id ? 'athlete_competition_entries' : 'kyorugi_registrations';
    attendanceByRegistration.set(`${source}:${registrationId}:${record.discipline}`, record);
  }

  for (const participant of participants) {
    if (participant.checkin_status === 'withdrawn') continue;
    const record = attendanceByRegistration.get(
      `${participant.registration_source}:${participant.id}:${participant.discipline}`,
    );
    const status = record?.attendance_status;
    participant.attendance_record_exists = Boolean(record);
    participant.server_checkin_status = record?.attendance_status ?? null;
    participant.server_marked_at = record?.marked_at ?? null;
    if (status !== 'checked_in' && status !== 'absent' && status !== 'pending' && status !== 'withdrawn') continue;
    participant.checkin_status = status;
    participant.checkin_time = status === 'checked_in' && record?.marked_at
      ? new Date(record.marked_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
      : undefined;
  }

  return participants;
}

export function mapKyorugiMatches(rows: Record<string, any>[], categories: CategoryMeta[]): CompetitionDayMatch[] {
  const categoriesById = new Map(
    categories.filter((category) => category.id).map((category) => [String(category.id), category]),
  );
  return rows.map((row, index) => ({
    id: String(row.id),
    round_name: String(row.round_name ?? ''),
    match_number: Number(row.match_number ?? index + 1),
    tatami: row.tatami == null ? undefined : Number(row.tatami),
    red_name: String(row.red_name ?? ''),
    red_club: String(row.red_club ?? ''),
    red_score: Number(row.red_score ?? 0),
    red_penalties: Number(row.red_penalties ?? 0),
    blue_name: String(row.blue_name ?? ''),
    blue_club: String(row.blue_club ?? ''),
    blue_score: Number(row.blue_score ?? 0),
    blue_penalties: Number(row.blue_penalties ?? 0),
    winner_side: row.winner_side === 'red' || row.winner_side === 'blue' ? row.winner_side : null,
    win_method: String(row.win_method ?? ''),
    match_status: normalizeMatchStatus(row.match_status),
    discipline: 'kyorugi',
    category: String(categoriesById.get(String(row.category_id ?? ''))?.name ?? ''),
  }));
}

function scoreForAthlete(
  rows: Record<string, any>[],
  athleteId: unknown,
  athleteName: unknown,
  fallback: unknown,
): number {
  const name = normalizeText(athleteName);
  const matching = rows.filter((row) =>
    (athleteId && String(row.athlete_id ?? '') === String(athleteId))
    || (name && normalizeText(row.athlete_name) === name),
  );
  const scores = matching
    .filter((row) => row.final_score != null)
    .map((row) => Number(row.final_score))
    .filter(Number.isFinite);
  if (scores.length) return scores.reduce((sum, score) => sum + score, 0) / scores.length;
  const fallbackScore = Number(fallback ?? 0);
  return Number.isFinite(fallbackScore) ? fallbackScore : 0;
}

export function mapScoringBouts(
  bouts: Record<string, any>[],
  poomsaeScores: Record<string, any>[],
  casseScores: Record<string, any>[],
): CompetitionDayMatch[] {
  return bouts.map((bout, index) => {
    const discipline = normalizeCompetitionDiscipline(bout.bout_type) ?? 'poomsae';
    const scoreRows = discipline === 'casse' ? casseScores : poomsaeScores;
    const boutScoreRows = scoreRows.filter((row) => String(row.bout_id ?? '') === String(bout.id));
    const winner = normalizeText(bout.winner);
    return {
      id: String(bout.id),
      round_name: String(bout.round_name ?? 'Passages'),
      match_number: index + 1,
      tatami: bout.tatami_number == null ? undefined : Number(bout.tatami_number),
      red_name: String(bout.red_athlete_name ?? ''),
      red_club: String(bout.red_club ?? ''),
      red_score: scoreForAthlete(boutScoreRows, bout.red_athlete_id, bout.red_athlete_name, bout.red_score),
      red_penalties: Number(bout.red_gam_jeom ?? 0),
      blue_name: String(bout.blue_athlete_name ?? ''),
      blue_club: String(bout.blue_club ?? ''),
      blue_score: scoreForAthlete(boutScoreRows, bout.blue_athlete_id, bout.blue_athlete_name, bout.blue_score),
      blue_penalties: Number(bout.blue_gam_jeom ?? 0),
      winner_side: winner === 'red' || winner === 'blue' ? winner : null,
      win_method: '',
      match_status: normalizeMatchStatus(bout.bout_status),
      discipline,
      category: String(bout.category_name ?? ''),
    };
  });
}

export function mapCompetitionDaySlots(
  rows: Record<string, any>[],
  categories: CategoryMeta[],
): CompetitionDayScheduledSlot[] {
  const disciplinesByName = new Map<string, Set<CompetitionDayDiscipline>>();
  for (const category of categories) {
    const categoryName = normalizeText(category.name);
    const discipline = normalizeCompetitionDiscipline(category.comp_type);
    if (!categoryName || !discipline) continue;
    const disciplines = disciplinesByName.get(categoryName) ?? new Set<CompetitionDayDiscipline>();
    disciplines.add(discipline);
    disciplinesByName.set(categoryName, disciplines);
  }

  return rows.map((row) => {
    const disciplines = disciplinesByName.get(normalizeText(row.category_name));
    return {
      id: String(row.id),
      category_name: String(row.category_name ?? ''),
      discipline: disciplines?.size === 1 ? Array.from(disciplines)[0] : null,
      match_id: String(row.match_id ?? ''),
      red_athlete: String(row.red_athlete ?? ''),
      blue_athlete: String(row.blue_athlete ?? ''),
      round_name: String(row.round_name ?? ''),
      tatami_number: Number(row.tatami_number ?? 0),
      scheduled_time: String(row.scheduled_time ?? ''),
      duration_minutes: Number(row.duration_minutes ?? 0),
      slot_status: normalizeMatchStatus(row.slot_status),
    };
  });
}
