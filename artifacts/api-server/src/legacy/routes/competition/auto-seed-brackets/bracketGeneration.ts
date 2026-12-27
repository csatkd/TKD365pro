import { createHash } from 'node:crypto';
import { generateBracketData, resolveBracketProgression, seedParticipants } from '@workspace/api-zod';

export { generateBracketData, seedParticipants };
export type {
  BracketData,
  BracketMatch,
  BracketSide,
  BracketType,
  MatchOutcomeRecord,
  Participant,
  Round,
} from '@workspace/api-zod';
import type { BracketData, BracketType, MatchOutcomeRecord, Participant } from '@workspace/api-zod';

export interface ApprovedEntry {
  id: string;
  athlete_id: string | null;
  category?: string | null;
  category_id?: string | null;
  category_name?: string | null;
  competition_type?: string | null;
  discipline?: string | null;
}

export interface CompetitionCategory {
  id: string;
  name: string;
  comp_type: string | null;
  bracket_type: string | null;
  is_active: boolean;
  max_participants?: number | null;
  gender?: string | null;
  age_group?: string | null;
  weight_min?: number | string | null;
  weight_max?: number | string | null;
}

export interface ResolvedCategoryGroup {
  category: CompetitionCategory;
  entries: ApprovedEntry[];
}

export interface CategoryResolutionError {
  category: string;
  error: string;
}

export interface LegacyKyorugiCategory {
  id: string;
  name: string;
}

export interface ExistingKyorugiMatch {
  id: string;
  category_id: string | null;
  round_name: string;
  match_number: number;
  red_athlete_id: string | null;
  blue_athlete_id: string | null;
  red_score: number | null;
  blue_score: number | null;
  winner_side: string | null;
  win_method: string | null;
  match_status: string | null;
}

export interface ScheduledKyorugiMatch {
  id: string;
  competition_id: string;
  category_id: string;
  round_name: string;
  match_number: number;
  tatami: number;
  scheduled_time: string | null;
  red_athlete_id: string;
  red_name: string;
  red_club: string;
  red_score: number;
  red_penalties: number;
  blue_athlete_id: string;
  blue_name: string;
  blue_club: string;
  blue_score: number;
  blue_penalties: number;
  winner_side: null;
  win_method: '';
  match_status: 'scheduled';
  duration_secs: number;
  notes: string;
  bracket_match_id: string;
}

export interface KyorugiMatchSyncPlan {
  matches: ScheduledKyorugiMatch[];
  reused: number;
  skippedByes: number;
  skippedUnresolved: number;
  nextMatchNumber: number;
  errors: string[];
}

function normalize(value: string | null | undefined): string {
  return (value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

export function resolveLegacyKyorugiCategoryId(
  competitionCategoryName: string,
  legacyCategories: LegacyKyorugiCategory[],
): { categoryId: string | null; error: string | null } {
  const categoryKey = normalize(competitionCategoryName);
  const matches = legacyCategories.filter(category => normalize(category.name) === categoryKey);
  if (matches.length === 1) return { categoryId: matches[0].id, error: null };
  return {
    categoryId: null,
    error: matches.length === 0
      ? 'Aucune catégorie Kyorugi correspondante n’existe pour enregistrer les combats'
      : 'Plusieurs catégories Kyorugi correspondent à ce nom; le rattachement des combats est ambigu',
  };
}

/**
 * The Kyorugi screens read categories from kyorugi_categories. Mirror an official
 * category there under the same id, so that a retry cannot create a second copy.
 */
export function buildLegacyKyorugiCategory(competitionId: string, category: CompetitionCategory) {
  const gender = normalize(category.gender);
  return {
    id: category.id,
    competition_id: competitionId,
    name: category.name,
    gender: ['h', 'm', 'homme', 'male'].includes(gender)
      ? 'H'
      : ['f', 'femme', 'female'].includes(gender) ? 'F' : 'Mixte',
    age_group: category.age_group ?? '',
    weight_min: Number(category.weight_min ?? 0),
    weight_max: Number(category.weight_max ?? 999),
    format: 'individual',
    is_active: true,
  };
}

function isPlaceholderName(value: string | null | undefined): boolean {
  return !value?.trim() ||
    /^(?:bye|vainqueur|perdant|winner|loser|tbd|à déterminer|a determiner)\b/i.test(value.trim());
}

export function deterministicKyorugiMatchId(competitionId: string, categoryId: string, matchId: string): string {
  const digest = createHash('sha1')
    .update(`tkd365-kyorugi-match|${competitionId}|${categoryId}|${matchId}`)
    .digest('hex')
    .slice(0, 32)
    .split('');
  digest[12] = '5';
  digest[16] = ((Number.parseInt(digest[16], 16) & 0x3) | 0x8).toString(16);
  const hex = digest.join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function materializeResolvedKyorugiProgression(
  bracketData: BracketData,
  outcomes: Record<string, MatchOutcomeRecord>,
): { bracketData: BracketData; readyMatchIds: string[]; errors: string[] } {
  const progression = new Map(
    resolveBracketProgression(bracketData, outcomes).map(item => [item.match.match_id, item]),
  );
  const readyMatchIds: string[] = [];
  const errors: string[] = [];
  const rounds = bracketData.rounds.map(round => ({
    ...round,
    matches: round.matches.map(match => {
      if (match.winner) return match;
      const resolved = progression.get(match.match_id);
      if (!resolved?.active || !resolved.ready || !resolved.red || !resolved.blue) return match;
      if (!resolved.red.athlete_id || !resolved.blue.athlete_id) {
        errors.push(`Le combat ${match.match_id} est prêt, mais il manque un identifiant d’athlète`);
        return match;
      }
      if (resolved.red.athlete_id === resolved.blue.athlete_id) {
        errors.push(`Le combat ${match.match_id} contient deux fois le même athlète`);
        return match;
      }
      readyMatchIds.push(match.match_id);
      return {
        ...match,
        red: resolved.red.name,
        blue: resolved.blue.name,
        red_id: resolved.red.athlete_id,
        blue_id: resolved.blue.athlete_id,
        red_from_match_id: undefined,
        blue_from_match_id: undefined,
        red_from_outcome: undefined,
        blue_from_outcome: undefined,
        conditional_on_match_id: undefined,
        conditional_winner_side: undefined,
      };
    }),
  }));
  return {
    bracketData: { ...bracketData, rounds },
    readyMatchIds,
    errors,
  };
}

function matchesSamePair(
  existing: ExistingKyorugiMatch,
  categoryId: string,
  roundName: string,
  redAthleteId: string,
  blueAthleteId: string,
): boolean {
  return existing.category_id === categoryId &&
    existing.round_name === roundName &&
    existing.red_athlete_id === redAthleteId &&
    existing.blue_athlete_id === blueAthleteId;
}

export function planScheduledKyorugiMatches(
  bracketData: BracketData,
  competitionId: string,
  categoryId: string,
  existingMatches: ExistingKyorugiMatch[],
  firstMatchNumber: number,
): KyorugiMatchSyncPlan {
  const matches: ScheduledKyorugiMatch[] = [];
  const errors: string[] = [];
  const participantByAthleteId = new Map(
    bracketData.participants
      .filter(participant => participant.athlete_id)
      .map(participant => [participant.athlete_id!, participant]),
  );
  const plannedIds = new Set<string>();
  let reused = 0;
  let skippedByes = 0;
  let skippedUnresolved = 0;
  let nextMatchNumber = firstMatchNumber;

  for (const round of bracketData.rounds) {
    for (const match of round.matches) {
      const isBye = Boolean(match.winner) ||
        (isPlaceholderName(match.red) && /^bye\b/i.test(match.red.trim())) ||
        (isPlaceholderName(match.blue) && /^bye\b/i.test(match.blue.trim()));
      if (isBye) {
        skippedByes += 1;
        continue;
      }
      if (
        match.conditional_on_match_id ||
        match.red_from_match_id ||
        match.blue_from_match_id ||
        isPlaceholderName(match.red) ||
        isPlaceholderName(match.blue)
      ) {
        skippedUnresolved += 1;
        continue;
      }
      if (!match.red_id || !match.blue_id) {
        errors.push(`Le combat ${match.match_id || '(sans identifiant)'} n’a pas les deux identifiants d’athlètes`);
        continue;
      }

      const red = participantByAthleteId.get(match.red_id);
      const blue = participantByAthleteId.get(match.blue_id);
      if (!match.match_id || match.red_id === match.blue_id || !red?.name?.trim() || !blue?.name?.trim()) {
        errors.push(`Le combat ${match.match_id || '(sans identifiant)'} contient une paire d’athlètes invalide`);
        continue;
      }

      const id = deterministicKyorugiMatchId(competitionId, categoryId, match.match_id);
      if (plannedIds.has(id)) {
        errors.push(`L’identifiant de combat ${match.match_id} apparaît plusieurs fois dans le tirage`);
        continue;
      }
      plannedIds.add(id);

      const existingById = existingMatches.find(existing => existing.id === id);
      if (existingById) {
        if (!matchesSamePair(existingById, categoryId, round.round_name, match.red_id, match.blue_id)) {
          errors.push(`Le combat ${match.match_id} existe déjà avec des données différentes; aucune donnée n’a été remplacée`);
        } else {
          reused += 1;
        }
        continue;
      }

      const samePair = existingMatches.filter(existing =>
        matchesSamePair(existing, categoryId, round.round_name, match.red_id!, match.blue_id!),
      );
      if (samePair.length === 1) {
        reused += 1;
        continue;
      }
      if (samePair.length > 1) {
        errors.push(`Plusieurs combats existants correspondent à ${match.match_id}; vérification manuelle requise`);
        continue;
      }
      const reversedPair = existingMatches.find(existing =>
        existing.category_id === categoryId &&
        existing.round_name === round.round_name &&
        existing.red_athlete_id === match.blue_id &&
        existing.blue_athlete_id === match.red_id,
      );
      if (reversedPair) {
        errors.push(`Le combat ${match.match_id} existe déjà avec les coins inversés; il a été préservé`);
        continue;
      }

      matches.push({
        id,
        competition_id: competitionId,
        category_id: categoryId,
        round_name: round.round_name,
        match_number: nextMatchNumber,
        tatami: 1,
        scheduled_time: null,
        red_athlete_id: match.red_id,
        red_name: match.red,
        red_club: red.club ?? '',
        red_score: 0,
        red_penalties: 0,
        blue_athlete_id: match.blue_id,
        blue_name: match.blue,
        blue_club: blue.club ?? '',
        blue_score: 0,
        blue_penalties: 0,
        winner_side: null,
        win_method: '',
        match_status: 'scheduled',
        duration_secs: 0,
        notes: '',
        bracket_match_id: match.match_id,
      });
      nextMatchNumber += 1;
    }
  }

  return { matches, reused, skippedByes, skippedUnresolved, nextMatchNumber, errors };
}

function entryDiscipline(entry: ApprovedEntry): string {
  return normalize(entry.discipline || entry.competition_type);
}

/**
 * Resolve registrations to active category records. Never merge entries that
 * have no category into a shared "Sans catégorie" bracket.
 */
export function groupEntriesByCategory(
  entries: ApprovedEntry[],
  categories: CompetitionCategory[],
): { groups: ResolvedCategoryGroup[]; errors: CategoryResolutionError[] } {
  const activeCategories = categories.filter(category => category.is_active);
  const byId = new Map(activeCategories.map(category => [category.id, category]));
  const byName = new Map<string, CompetitionCategory[]>();
  for (const category of activeCategories) {
    const key = normalize(category.name);
    byName.set(key, [...(byName.get(key) ?? []), category]);
  }

  const groups = new Map<string, ResolvedCategoryGroup>();
  const errors: CategoryResolutionError[] = [];
  const invalidCategoryIds = new Set<string>();
  const athleteIdsByCategory = new Map<string, Set<string>>();

  for (const entry of entries) {
    const label = entry.category_name?.trim() || entry.category?.trim() || 'Catégorie absente';
    let category = entry.category_id ? byId.get(entry.category_id) : undefined;
    if (entry.category_id && !category) {
      errors.push({ category: label, error: 'La catégorie liée est inactive ou introuvable' });
      continue;
    }

    if (!category) {
      const discipline = entryDiscipline(entry);
      let resolved: CompetitionCategory | undefined;
      let ambiguous = false;
      for (const rawName of [entry.category_name, entry.category]) {
        if (!rawName?.trim()) continue;
        let candidates = byName.get(normalize(rawName)) ?? [];
        if (discipline) {
          const disciplineMatches = candidates.filter(
            candidate => normalize(candidate.comp_type) === discipline,
          );
          if (disciplineMatches.length > 0) candidates = disciplineMatches;
        }
        if (candidates.length === 1) {
          resolved = candidates[0];
          break;
        }
        if (candidates.length > 1) {
          ambiguous = true;
          break;
        }
      }

      if (!resolved) {
        errors.push({
          category: label,
          error: ambiguous
            ? 'Le nom correspond à plusieurs catégories; une catégorie_id est nécessaire'
            : 'Aucune catégorie active ne correspond à cette inscription',
        });
        continue;
      }
      category = resolved;
    }

    const discipline = entryDiscipline(entry);
    if (discipline && normalize(category.comp_type) && normalize(category.comp_type) !== discipline) {
      invalidCategoryIds.add(category.id);
      errors.push({
        category: category.name,
        error: `La discipline de l’inscription (${entry.discipline || entry.competition_type}) ne correspond pas à la catégorie (${category.comp_type})`,
      });
      continue;
    }

    if (!entry.athlete_id) {
      invalidCategoryIds.add(category.id);
      errors.push({ category: category.name, error: 'Inscription approuvée sans athlète associé' });
      continue;
    }

    const athleteIds = athleteIdsByCategory.get(category.id) ?? new Set<string>();
    if (athleteIds.has(entry.athlete_id)) {
      invalidCategoryIds.add(category.id);
      errors.push({
        category: category.name,
        error: 'Un même athlète apparaît plusieurs fois dans les inscriptions approuvées',
      });
      continue;
    }
    athleteIds.add(entry.athlete_id);
    athleteIdsByCategory.set(category.id, athleteIds);

    const group = groups.get(category.id) ?? { category, entries: [] };
    group.entries.push(entry);
    groups.set(category.id, group);
  }

  return {
    groups: [...groups.values()].filter(group => !invalidCategoryIds.has(group.category.id)),
    errors,
  };
}

