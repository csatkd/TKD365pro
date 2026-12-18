export type BracketType =
  | 'single_elimination'
  | 'double_elimination'
  | 'repechage'
  | 'round_robin'
  | 'pool_play';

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
}

export interface Participant {
  id: string;
  name: string;
  club: string;
  seed?: number;
  athlete_id?: string;
}

export interface BracketMatch {
  match_id: string;
  position: number;
  red: string;
  blue: string;
  red_id?: string;
  blue_id?: string;
  red_from_match_id?: string;
  blue_from_match_id?: string;
  red_from_outcome?: 'winner' | 'loser';
  blue_from_outcome?: 'winner' | 'loser';
  winner?: string | null;
}

export interface Round {
  round_number: number;
  round_name: string;
  matches: BracketMatch[];
}

export interface BracketData {
  rounds: Round[];
  participants: Participant[];
}

export interface ResolvedCategoryGroup {
  category: CompetitionCategory;
  entries: ApprovedEntry[];
}

export interface CategoryResolutionError {
  category: string;
  error: string;
}

function normalize(value: string | null | undefined): string {
  return (value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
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

export function seedParticipants(
  participants: Participant[],
  random: () => number = Math.random,
): Participant[] {
  const withSeed = participants
    .filter(participant => participant.seed != null)
    .sort((a, b) => (a.seed ?? 99) - (b.seed ?? 99));
  const withoutSeed = participants.filter(participant => participant.seed == null);
  for (let index = withoutSeed.length - 1; index > 0; index -= 1) {
    const sample = random();
    if (!Number.isFinite(sample) || sample < 0 || sample >= 1) {
      throw new RangeError('La source aléatoire doit renvoyer une valeur comprise entre 0 et 1.');
    }
    const swapIndex = Math.floor(sample * (index + 1));
    [withoutSeed[index], withoutSeed[swapIndex]] = [withoutSeed[swapIndex], withoutSeed[index]];
  }
  return [...withSeed, ...withoutSeed].map((participant, index) => ({
    ...participant,
    seed: index + 1,
  }));
}

function roundName(roundNumber: number, totalRounds: number): string {
  const remaining = totalRounds - roundNumber + 1;
  if (remaining === 1) return 'Finale';
  if (remaining === 2) return 'Demi-finales';
  if (remaining === 3) return 'Quarts de finale';
  if (remaining === 4) return 'Huitièmes de finale';
  return `Tour ${roundNumber}`;
}

function seedOrder(size: number): number[] {
  if (size === 2) return [1, 2];
  const previous = seedOrder(size / 2);
  return previous.flatMap(seed => [seed, size + 1 - seed]);
}

interface BracketSlot {
  participant?: Participant;
  sourceMatchId?: string;
}

function matchSide(slot: BracketSlot | null): {
  name: string;
  athleteId?: string;
  fromMatchId?: string;
} {
  if (!slot) return { name: 'BYE' };
  return {
    name: slot.participant?.name ?? `Vainqueur ${slot.sourceMatchId}`,
    athleteId: slot.participant?.athlete_id,
    fromMatchId: slot.sourceMatchId,
  };
}

function generateSingleElimination(participants: Participant[]): BracketData {
  const size = 2 ** Math.ceil(Math.log2(Math.max(participants.length, 2)));
  const totalRounds = Math.log2(size);
  let slots: Array<BracketSlot | null> = seedOrder(size).map(seed =>
    seed <= participants.length ? { participant: participants[seed - 1] } : null,
  );
  const rounds: Round[] = [];

  for (let roundNumber = 1; roundNumber <= totalRounds; roundNumber += 1) {
    const matches: BracketMatch[] = [];
    const nextSlots: Array<BracketSlot | null> = [];

    for (let index = 0; index < slots.length; index += 2) {
      const redSlot = slots[index] ?? null;
      const blueSlot = slots[index + 1] ?? null;
      const position = index / 2 + 1;

      if (!redSlot && !blueSlot) {
        nextSlots.push(null);
        continue;
      }

      const matchId = `r${roundNumber}_m${position}`;
      const red = matchSide(redSlot);
      const blue = matchSide(blueSlot);
      const byeWinner = !redSlot
        ? blueSlot?.participant?.name ?? null
        : !blueSlot
          ? redSlot.participant?.name ?? null
          : null;

      matches.push({
        match_id: matchId,
        position,
        red: red.name,
        blue: blue.name,
        ...(red.athleteId ? { red_id: red.athleteId } : {}),
        ...(blue.athleteId ? { blue_id: blue.athleteId } : {}),
        ...(red.fromMatchId ? { red_from_match_id: red.fromMatchId, red_from_outcome: 'winner' as const } : {}),
        ...(blue.fromMatchId ? { blue_from_match_id: blue.fromMatchId, blue_from_outcome: 'winner' as const } : {}),
        winner: byeWinner,
      });

      if (byeWinner) {
        const advancingParticipant = redSlot?.participant ?? blueSlot?.participant;
        nextSlots.push({
          ...(advancingParticipant ? { participant: advancingParticipant } : {}),
          sourceMatchId: matchId,
        });
      } else {
        nextSlots.push({ sourceMatchId: matchId });
      }
    }

    if (matches.length > 0) {
      rounds.push({
        round_number: roundNumber,
        round_name: roundName(roundNumber, totalRounds),
        matches,
      });
    }
    slots = nextSlots;
  }

  return { rounds, participants };
}

function generateRoundRobin(participants: Participant[]): BracketData {
  const rotating: Array<Participant | null> = [...participants];
  if (rotating.length % 2 !== 0) rotating.push(null);
  const rounds: Round[] = [];
  const roundCount = rotating.length - 1;
  const matchesPerRound = rotating.length / 2;

  for (let roundIndex = 0; roundIndex < roundCount; roundIndex += 1) {
    const matches: BracketMatch[] = [];
    let position = 1;
    for (let index = 0; index < matchesPerRound; index += 1) {
      const red = rotating[index];
      const blue = rotating[rotating.length - 1 - index];
      if (red && blue) {
        matches.push({
          match_id: `rr_r${roundIndex + 1}_m${position}`,
          position,
          red: red.name,
          blue: blue.name,
          ...(red.athlete_id ? { red_id: red.athlete_id } : {}),
          ...(blue.athlete_id ? { blue_id: blue.athlete_id } : {}),
          winner: null,
        });
        position += 1;
      }
    }
    rounds.push({
      round_number: roundIndex + 1,
      round_name: `Round ${roundIndex + 1}`,
      matches,
    });

    const fixed = rotating[0];
    const rest = rotating.slice(1);
    rest.unshift(rest.pop()!);
    rotating.splice(0, rotating.length, fixed, ...rest);
  }

  return { rounds, participants };
}

export function generateBracketData(
  participants: Participant[],
  bracketType: BracketType,
  random: () => number = Math.random,
): BracketData {
  const seeded = seedParticipants(participants, random);
  if (bracketType === 'round_robin') return generateRoundRobin(seeded);
  if (bracketType === 'single_elimination') return generateSingleElimination(seeded);
  throw new Error(
    `Le format "${bracketType}" n’est pas pris en charge par la génération automatique. Utilisez l’élimination directe ou le round-robin.`,
  );
}
