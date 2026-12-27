// Shared rules for matching medalists to the club that will be notified, so the
// no-send preview and both publication senders cannot disagree.

export type ClubIssue = 'unknown' | 'homonym';
export type RecipientStatus = 'ready' | 'no_active_manager' | ClubIssue;

export interface ClubRecord {
  id: string;
  name: string;
  code?: string | null;
  city?: string | null;
}

export interface MedalResult {
  id: string;
  athlete_id: string | null;
  athlete_name: string | null;
  athlete_club: string | null;
  category_name: string | null;
  medal: string | null;
}

const PAGE_SIZE = 1000;
const MEDALS = ['gold', 'silver', 'bronze'] as const;

export function normalizeClubName(value: string | null | undefined): string {
  return (value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLocaleLowerCase();
}

export async function loadClubDirectory(supabase: any): Promise<{ data: ClubRecord[]; error: { message: string } | null }> {
  const clubs: ClubRecord[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabase
      .from('clubs')
      .select('id, name, code, city')
      .order('id')
      .range(from, from + PAGE_SIZE - 1);
    if (error) return { data: [], error };
    clubs.push(...(data ?? []));
    if ((data ?? []).length < PAGE_SIZE) return { data: clubs, error: null };
  }
}

/** Name → club id. A name shared by several clubs maps to null: never guess a recipient. */
export function indexClubsByName(clubs: ClubRecord[]): Map<string, string | null> {
  const byName = new Map<string, string | null>();
  for (const club of clubs) {
    const name = normalizeClubName(club.name);
    if (name) byName.set(name, byName.has(name) ? null : club.id);
  }
  return byName;
}

export interface PreviewClub {
  key: string;
  clubName: string;
  status: RecipientStatus;
  medals: { gold: number; silver: number; bronze: number };
  athletes: Array<{
    resultId: string;
    athleteName: string;
    categoryName: string;
    medal: string;
    /** The club comes from the athlete's own profile; the result text cannot override it. */
    linkedByProfile: boolean;
  }>;
}

/** Builds the preview. It contains names only, never e-mail addresses or phone numbers. */
export function buildRecipientPreview(
  results: MedalResult[],
  athleteClubIds: Map<string, string | null>,
  clubs: ClubRecord[],
  managedClubIds: Set<string>,
): PreviewClub[] {
  const byName = indexClubsByName(clubs);
  const nameById = new Map(clubs.map((club) => [club.id, club.name]));
  const groups = new Map<string, PreviewClub>();

  for (const result of results) {
    const medal = result.medal as (typeof MEDALS)[number];
    if (!MEDALS.includes(medal)) continue;

    const profileClubId = result.athlete_id ? athleteClubIds.get(result.athlete_id) ?? null : null;
    const name = normalizeClubName(result.athlete_club);
    const clubId = profileClubId ?? byName.get(name) ?? null;
    const status: RecipientStatus = clubId
      ? managedClubIds.has(clubId) ? 'ready' : 'no_active_manager'
      : byName.has(name) ? 'homonym' : 'unknown';
    const key = clubId ?? `${status}:${name}`;

    const group = groups.get(key) ?? {
      key,
      clubName: (clubId ? nameById.get(clubId) : null) ?? result.athlete_club?.trim() ?? '',
      status,
      medals: { gold: 0, silver: 0, bronze: 0 },
      athletes: [],
    };
    group.medals[medal] += 1;
    group.athletes.push({
      resultId: result.id,
      athleteName: result.athlete_name ?? 'Athlète',
      categoryName: result.category_name ?? 'Catégorie',
      medal,
      linkedByProfile: Boolean(profileClubId),
    });
    groups.set(key, group);
  }

  // Problems first.
  return [...groups.values()].sort((a, b) =>
    Number(a.status === 'ready') - Number(b.status === 'ready') || a.clubName.localeCompare(b.clubName, 'fr'));
}
