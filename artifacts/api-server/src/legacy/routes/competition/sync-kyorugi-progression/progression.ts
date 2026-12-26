import { resolveBracketProgression, type BracketData, type MatchOutcomeRecord } from '@workspace/api-zod';
import {
  deterministicMatchId,
  planScheduledKyorugiMatches,
  type ExistingKyorugiMatch,
  type ScheduledKyorugiMatch,
} from '../auto-seed-brackets/bracketGeneration';

/** Marks bouts cancelled by this process, so that a manual cancellation is never undone. */
export const AUTO_CANCEL_NOTE = 'Annulé automatiquement : résultat précédent à confirmer';

export type ProgressionMatch = ExistingKyorugiMatch & { notes?: string | null };

export interface ProgressionUpdate {
  id: string;
  expectedStatus: string;
  values: Record<string, string | null>;
}

export interface ProgressionPlan {
  inserts: ScheduledKyorugiMatch[];
  updates: ProgressionUpdate[];
  warnings: string[];
  nextMatchNumber: number;
}

const FINAL_STATUSES = ['completed', 'walkover', 'disqualified'];

const sameName = (a: string, b: string) => a.trim().toLocaleLowerCase('fr') === b.trim().toLocaleLowerCase('fr');

function isUnplayed(row: ProgressionMatch): boolean {
  return !row.red_score &&
    !row.blue_score &&
    !row.red_penalties &&
    !row.blue_penalties &&
    !row.duration_secs &&
    !row.winner_side &&
    !row.win_method;
}

/**
 * Work out which later-round bouts must be created or corrected from the
 * validated results. Results come from the Kyorugi bouts themselves and, for
 * tatami scoring, from `slotOutcomes` keyed by bracket match id.
 */
export function planKyorugiProgression(
  bracketData: BracketData,
  competitionId: string,
  categoryId: string,
  existingMatches: ProgressionMatch[],
  slotOutcomes: Record<string, MatchOutcomeRecord>,
  firstMatchNumber: number,
): ProgressionPlan {
  const warnings: string[] = [];
  const updates: ProgressionUpdate[] = [];
  const bouts = bracketData.rounds.flatMap(round => round.matches.map(match => ({ round, match })));
  const roundByMatchId = new Map(bouts.map(({ round, match }) => [match.match_id, round]));
  const idFor = (matchId: string) => deterministicMatchId(competitionId, categoryId, matchId);
  const generatedIds = new Set(bouts.map(({ match }) => idFor(match.match_id)));
  const rowById = new Map(existingMatches.map(row => [row.id, row]));
  // Bouts entered by hand are recognised by their round and pair of athletes.
  const manualRow = (matchId: string, red?: string, blue?: string) => {
    if (!red || !blue) return undefined;
    const found = existingMatches.filter(row =>
      !generatedIds.has(row.id) &&
      row.category_id === categoryId &&
      row.round_name === roundByMatchId.get(matchId)?.round_name &&
      ((row.red_athlete_id === red && row.blue_athlete_id === blue) ||
        (row.red_athlete_id === blue && row.blue_athlete_id === red)));
    return found.length === 1 ? found[0] : undefined;
  };

  const outcomes: Record<string, MatchOutcomeRecord> = {};
  const conflicting = new Set<string>();
  let changed = true;
  while (changed) {
    changed = false;
    for (const { match, red, blue, ready, active } of resolveBracketProgression(bracketData, outcomes)) {
      const matchId = match.match_id;
      if (!ready || !active || !red || !blue || match.winner || outcomes[matchId] || conflicting.has(matchId)) continue;
      const row = rowById.get(idFor(matchId)) ?? manualRow(matchId, red.athlete_id, blue.athlete_id);
      const sides: Array<'red' | 'blue'> = [];
      if (row && FINAL_STATUSES.includes(row.match_status ?? '') &&
          (row.winner_side === 'red' || row.winner_side === 'blue')) {
        const winnerId = row.winner_side === 'red' ? row.red_athlete_id : row.blue_athlete_id;
        if (winnerId && winnerId === red.athlete_id) sides.push('red');
        else if (winnerId && winnerId === blue.athlete_id) sides.push('blue');
      }
      const slot = slotOutcomes[matchId];
      if (slot && sameName(slot.red_name, red.name) && sameName(slot.blue_name, blue.name)) {
        sides.push(slot.winner_side);
      }
      if (sides.length === 0) continue;
      if (sides.some(side => side !== sides[0])) {
        conflicting.add(matchId);
        warnings.push(`Le combat ${matchId} a deux résultats contradictoires; le tour suivant attend une vérification`);
        continue;
      }
      outcomes[matchId] = {
        winner_side: sides[0],
        red_name: red.name,
        blue_name: blue.name,
        red_id: red.athlete_id,
        blue_id: blue.athlete_id,
      };
      changed = true;
    }
  }

  const toCreate = new Map<string, { red: string; blue: string; red_id?: string; blue_id?: string }>();
  for (const { match, red, blue, ready, active } of resolveBracketProgression(bracketData, outcomes)) {
    // Opening pairings belong to the draw itself.
    if (!match.red_from_match_id && !match.blue_from_match_id && !match.conditional_on_match_id) continue;
    const row = rowById.get(idFor(match.match_id));
    const isWaiting = row?.match_status === 'scheduled' || row?.match_status === 'pending';
    const autoCancelled = row?.match_status === 'cancelled' && row.notes === AUTO_CANCEL_NOTE;

    if (!ready || !active || !red || !blue) {
      if (row && isWaiting && isUnplayed(row)) {
        updates.push({ id: row.id, expectedStatus: row.match_status!, values: { match_status: 'cancelled', notes: AUTO_CANCEL_NOTE } });
      }
      continue;
    }
    if (!row) {
      if (!manualRow(match.match_id, red.athlete_id, blue.athlete_id)) {
        toCreate.set(match.match_id, { red: red.name, blue: blue.name, red_id: red.athlete_id, blue_id: blue.athlete_id });
      }
      continue;
    }
    const samePair = row.red_athlete_id === red.athlete_id && row.blue_athlete_id === blue.athlete_id;
    if (samePair && !autoCancelled) continue;
    if ((isWaiting || autoCancelled) && isUnplayed(row) && red.athlete_id && blue.athlete_id) {
      const club = (athleteId: string) =>
        bracketData.participants.find(participant => participant.athlete_id === athleteId)?.club ?? '';
      updates.push({
        id: row.id,
        expectedStatus: row.match_status!,
        values: {
          red_athlete_id: red.athlete_id, red_name: red.name, red_club: club(red.athlete_id),
          blue_athlete_id: blue.athlete_id, blue_name: blue.name, blue_club: club(blue.athlete_id),
          match_status: 'scheduled', notes: '',
        },
      });
    } else {
      warnings.push(`Le combat ${match.match_id} a déjà commencé avec d’autres athlètes; il n’a pas été modifié`);
    }
  }

  const creation = planScheduledKyorugiMatches(
    {
      ...bracketData,
      rounds: bracketData.rounds.map(round => ({
        ...round,
        matches: round.matches.filter(match => toCreate.has(match.match_id)).map(match => ({
          match_id: match.match_id,
          position: match.position,
          ...toCreate.get(match.match_id)!,
        })),
      })),
    },
    competitionId,
    categoryId,
    // A final rematch has the same pair as the first final: only its own id counts.
    [],
    firstMatchNumber,
  );

  return {
    inserts: creation.matches,
    updates,
    warnings: [...warnings, ...creation.errors],
    nextMatchNumber: creation.nextMatchNumber,
  };
}
