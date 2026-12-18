export type BracketType =
  | 'single_elimination'
  | 'double_elimination'
  | 'repechage'
  | 'round_robin'
  | 'pool_play';

export type BracketSide = 'winners' | 'losers' | 'grand_final';
export type MatchOutcome = 'winner' | 'loser';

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
  red_from_outcome?: MatchOutcome;
  blue_from_outcome?: MatchOutcome;
  bracket_side?: BracketSide;
  conditional_on_match_id?: string;
  conditional_winner_side?: 'red' | 'blue';
  winner?: string | null;
}

export interface Round {
  round_number: number;
  round_name: string;
  bracket_side?: BracketSide;
  matches: BracketMatch[];
}

export interface BracketData {
  rounds: Round[];
  participants: Participant[];
  bracket_type?: BracketType;
}

export interface MatchOutcomeRecord {
  winner_side: 'red' | 'blue';
  red_name: string;
  blue_name: string;
  red_id?: string | null;
  blue_id?: string | null;
}

export interface ResolvedParticipant {
  name: string;
  athlete_id?: string;
}

export interface ResolvedBracketMatch {
  match: BracketMatch;
  red: ResolvedParticipant | null;
  blue: ResolvedParticipant | null;
  ready: boolean;
  condition_known: boolean;
  active: boolean;
}

interface BracketSlot {
  participant?: Participant;
  sourceMatchId?: string;
  outcome?: MatchOutcome;
}

function isPlaceholder(name: string | null | undefined): boolean {
  return !name?.trim() || /^(?:vainqueur|perdant|winner|loser|tbd|à déterminer|a determiner)\b/i.test(name.trim());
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

function slotSide(slot: BracketSlot | null, defaultOutcome: MatchOutcome = 'winner'): {
  name: string;
  athleteId?: string;
  fromMatchId?: string;
  fromOutcome?: MatchOutcome;
} {
  if (!slot) return { name: 'BYE' };
  if (slot.participant) {
    return { name: slot.participant.name, athleteId: slot.participant.athlete_id };
  }
  const outcome = slot.outcome ?? defaultOutcome;
  const label = outcome === 'loser' ? 'Perdant' : 'Vainqueur';
  return {
    name: `${label} ${slot.sourceMatchId}`,
    fromMatchId: slot.sourceMatchId,
    fromOutcome: outcome,
  };
}

function buildMatch(
  matchId: string,
  position: number,
  redSlot: BracketSlot | null,
  blueSlot: BracketSlot | null,
  bracketSide: BracketSide,
  options: Pick<BracketMatch, 'conditional_on_match_id' | 'conditional_winner_side'> = {},
): BracketMatch {
  const red = slotSide(redSlot);
  const blue = slotSide(blueSlot);
  return {
    match_id: matchId,
    position,
    red: red.name,
    blue: blue.name,
    ...(red.athleteId ? { red_id: red.athleteId } : {}),
    ...(blue.athleteId ? { blue_id: blue.athleteId } : {}),
    ...(red.fromMatchId ? {
      red_from_match_id: red.fromMatchId,
      red_from_outcome: red.fromOutcome,
    } : {}),
    ...(blue.fromMatchId ? {
      blue_from_match_id: blue.fromMatchId,
      blue_from_outcome: blue.fromOutcome,
    } : {}),
    bracket_side: bracketSide,
    winner: null,
    ...options,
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
      const match = buildMatch(
        matchId,
        position,
        redSlot,
        blueSlot,
        'winners',
      );
      const byeWinner = !redSlot ? 'blue' : !blueSlot ? 'red' : null;
      match.winner = byeWinner;
      matches.push(match);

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
        bracket_side: 'winners',
        matches,
      });
    }
    slots = nextSlots;
  }

  return { rounds, participants, bracket_type: 'single_elimination' };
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

  return { rounds, participants, bracket_type: 'round_robin' };
}

function generateDoubleElimination(participants: Participant[]): BracketData {
  if (participants.length < 2) {
    throw new Error('La double élimination exige au moins deux participants.');
  }

  const size = 2 ** Math.ceil(Math.log2(participants.length));
  const totalWinnerRounds = Math.log2(size);
  let winnerSlots: Array<BracketSlot | null> = seedOrder(size).map(seed =>
    seed <= participants.length ? { participant: participants[seed - 1] } : null,
  );
  const winnersRounds: Round[] = [];
  const losersByWinnersRound: BracketSlot[][] = [];
  let winnerChampion: BracketSlot | null = null;

  for (let roundNumber = 1; roundNumber <= totalWinnerRounds; roundNumber += 1) {
    const matches: BracketMatch[] = [];
    const nextSlots: Array<BracketSlot | null> = [];
    const losers: BracketSlot[] = [];

    for (let index = 0; index < winnerSlots.length; index += 2) {
      const redSlot = winnerSlots[index] ?? null;
      const blueSlot = winnerSlots[index + 1] ?? null;
      const position = index / 2 + 1;

      if (!redSlot && !blueSlot) {
        nextSlots.push(null);
        continue;
      }
      if (!redSlot || !blueSlot) {
        nextSlots.push(redSlot ?? blueSlot);
        continue;
      }

      const matchId = `wb_r${roundNumber}_m${position}`;
      matches.push(buildMatch(matchId, position, redSlot, blueSlot, 'winners'));
      nextSlots.push({ sourceMatchId: matchId, outcome: 'winner' });
      losers.push({ sourceMatchId: matchId, outcome: 'loser' });
    }

    if (matches.length > 0) {
      winnersRounds.push({
        round_number: roundNumber,
        round_name: `Tableau gagnants — ${roundName(roundNumber, totalWinnerRounds)}`,
        bracket_side: 'winners',
        matches,
      });
    }
    losersByWinnersRound.push(losers);
    winnerSlots = nextSlots;
  }
  winnerChampion = winnerSlots.find(Boolean) ?? null;

  const rounds: Round[] = [];
  const appendRound = (name: string, side: BracketSide, matches: BracketMatch[]) => {
    if (!matches.length) return;
    const roundNumber = rounds.length + 1;
    rounds.push({
      round_number: roundNumber,
      round_name: name,
      bracket_side: side,
      matches: matches.map((match, index) => ({ ...match, position: index + 1 })),
    });
  };

  let loserRound = 1;
  const makeLoserPairs = (
    pairs: Array<[BracketSlot, BracketSlot]>,
    carried: BracketSlot[],
    label: string,
  ): BracketSlot[] => {
    const matches = pairs.map(([red, blue], index) => {
      const matchId = `lb_r${loserRound}_m${index + 1}`;
      return buildMatch(matchId, index + 1, red, blue, 'losers');
    });
    const winners = matches.map(match => ({
      sourceMatchId: match.match_id,
      outcome: 'winner' as const,
    }));
    appendRound(label, 'losers', matches);
    loserRound += 1;
    return [...winners, ...carried];
  };

  const firstWinnerRound = winnersRounds[0];
  if (firstWinnerRound) {
    appendRound(firstWinnerRound.round_name, 'winners', firstWinnerRound.matches);
  }

  const consolidateLosers = (pool: BracketSlot[], targetCount: number): BracketSlot[] => {
    let current = pool;
    while (current.length > targetCount && current.length > 1) {
      const pairs: Array<[BracketSlot, BracketSlot]> = [];
      const carried: BracketSlot[] = [];
      for (let index = 0; index < current.length; index += 2) {
        if (current[index + 1]) pairs.push([current[index], current[index + 1]]);
        else carried.push(current[index]);
      }
      if (!pairs.length) break;
      current = makeLoserPairs(pairs, carried, `Tableau perdants — Tour ${loserRound}`);
    }
    return current;
  };

  const feedNewLosers = (
    existing: BracketSlot[],
    incoming: BracketSlot[],
  ): BracketSlot[] => {
    const pairs: Array<[BracketSlot, BracketSlot]> = [];
    const carried: BracketSlot[] = [];
    const shared = Math.min(existing.length, incoming.length);
    for (let index = 0; index < shared; index += 1) {
      pairs.push([existing[index], incoming[index]]);
    }
    const extras = existing.length > incoming.length
      ? existing.slice(shared)
      : incoming.slice(shared);
    for (let index = 0; index < extras.length; index += 2) {
      if (extras[index + 1]) pairs.push([extras[index], extras[index + 1]]);
      else carried.push(extras[index]);
    }
    if (!pairs.length) return [...existing, ...incoming];
    return makeLoserPairs(pairs, carried, `Tableau perdants — Tour ${loserRound}`);
  };

  let loserPool = losersByWinnersRound[0] ?? [];
  const firstLoserTarget = winnersRounds[1]?.matches.length ?? 1;
  loserPool = consolidateLosers(loserPool, firstLoserTarget);

  for (let winnerRoundIndex = 1; winnerRoundIndex < winnersRounds.length; winnerRoundIndex += 1) {
    const winnerRound = winnersRounds[winnerRoundIndex];
    appendRound(winnerRound.round_name, 'winners', winnerRound.matches);
    const incomingLosers = losersByWinnersRound[winnerRoundIndex] ?? [];
    if (incomingLosers.length) {
      loserPool = feedNewLosers(loserPool, incomingLosers);
    }
    const targetCount = winnersRounds[winnerRoundIndex + 1]?.matches.length ?? 1;
    loserPool = consolidateLosers(loserPool, targetCount);
  }

  loserPool = consolidateLosers(loserPool, 1);
  const loserChampion = loserPool[0] ?? null;
  if (!winnerChampion || !loserChampion) {
    throw new Error('Impossible de construire les deux tableaux de la double élimination.');
  }

  const grandFinalId = 'gf_main';
  appendRound('Grande finale — Tableau gagnants contre tableau perdants', 'grand_final', [
    buildMatch(grandFinalId, 1, winnerChampion, loserChampion, 'grand_final'),
  ]);
  appendRound('Finale de remise conditionnelle', 'grand_final', [
    buildMatch(
      'gf_reset',
      1,
      { sourceMatchId: grandFinalId, outcome: 'winner' },
      { sourceMatchId: grandFinalId, outcome: 'loser' },
      'grand_final',
      { conditional_on_match_id: grandFinalId, conditional_winner_side: 'blue' },
    ),
  ]);

  return { rounds, participants, bracket_type: 'double_elimination' };
}

export function generateBracketData(
  participants: Participant[],
  bracketType: BracketType,
  random: () => number = Math.random,
): BracketData {
  const seeded = seedParticipants(participants, random);
  if (bracketType === 'round_robin') return generateRoundRobin(seeded);
  if (bracketType === 'single_elimination') return generateSingleElimination(seeded);
  if (bracketType === 'double_elimination') return generateDoubleElimination(seeded);
  throw new Error(
    `Le format "${bracketType}" n’est pas pris en charge par la génération automatique.`,
  );
}

function resolveSide(
  match: BracketMatch,
  color: 'red' | 'blue',
  outcomes: Record<string, MatchOutcomeRecord>,
): ResolvedParticipant | null {
  const fromMatchId = color === 'red' ? match.red_from_match_id : match.blue_from_match_id;
  if (fromMatchId) {
    const outcome = outcomes[fromMatchId];
    if (!outcome) return null;
    const requestedOutcome = color === 'red'
      ? match.red_from_outcome ?? 'winner'
      : match.blue_from_outcome ?? 'winner';
    const winnerIsRed = outcome.winner_side === 'red';
    const useRed = requestedOutcome === 'winner' ? winnerIsRed : !winnerIsRed;
    const name = useRed ? outcome.red_name : outcome.blue_name;
    const athleteId = useRed ? outcome.red_id : outcome.blue_id;
    return isPlaceholder(name) ? null : { name, ...(athleteId ? { athlete_id: athleteId } : {}) };
  }

  const name = match[color];
  const athleteId = color === 'red' ? match.red_id : match.blue_id;
  return isPlaceholder(name) ? null : { name, ...(athleteId ? { athlete_id: athleteId } : {}) };
}

export function resolveBracketProgression(
  bracketData: BracketData,
  outcomes: Record<string, MatchOutcomeRecord>,
): ResolvedBracketMatch[] {
  return bracketData.rounds.flatMap(round => round.matches.map(match => {
    const red = resolveSide(match, 'red', outcomes);
    const blue = resolveSide(match, 'blue', outcomes);
    const ready = Boolean(red && blue);
    if (!match.conditional_on_match_id) {
      return { match, red, blue, ready, condition_known: true, active: true };
    }
    const conditionalOutcome = outcomes[match.conditional_on_match_id];
    const conditionKnown = Boolean(conditionalOutcome);
    const active = Boolean(
      conditionalOutcome &&
      conditionalOutcome.winner_side === match.conditional_winner_side,
    );
    return { match, red, blue, ready, condition_known: conditionKnown, active };
  }));
}
