import type { MatchOutcomeRecord } from '@workspace/api-zod';
import type { createClient } from '../../../supabaseServer';
import { resolveLegacyKyorugiCategoryId } from '../auto-seed-brackets/bracketGeneration';
import { planKyorugiProgression, type ProgressionMatch } from './progression';

type Supabase = Awaited<ReturnType<typeof createClient>>;

export interface ProgressionSummary {
  created: number;
  updated: number;
  warnings: string[];
}

function rows<T>(result: { data: T[] | null; error: { message: string } | null }, label: string): T[] {
  if (result.error) throw new Error(`Impossible de lire ${label} : ${result.error.message}`);
  return result.data ?? [];
}

export async function syncKyorugiProgression(supabase: Supabase, competitionId: string): Promise<ProgressionSummary> {
  const [bracketResult, categoryResult, matchResult, slotResult] = await Promise.all([
    supabase.from('competition_brackets').select('id, category_name, bracket_data')
      .eq('competition_id', competitionId),
    supabase.from('kyorugi_categories').select('id, name').eq('competition_id', competitionId),
    supabase.from('kyorugi_matches')
      .select('id, category_id, round_name, match_number, red_athlete_id, blue_athlete_id, red_score, blue_score, red_penalties, blue_penalties, duration_secs, winner_side, win_method, match_status, notes')
      .eq('competition_id', competitionId),
    supabase.from('tatami_match_slots').select('id, bracket_id, match_id, red_athlete, blue_athlete')
      .eq('competition_id', competitionId).eq('slot_status', 'completed'),
  ]);
  const brackets = rows(bracketResult, 'les tableaux');
  const categories = rows(categoryResult, 'les catégories Kyorugi');
  const matches = rows(matchResult, 'les combats') as ProgressionMatch[];
  const slots = rows(slotResult, 'les créneaux tatami');

  const slotIds = slots.map(slot => slot.id);
  const scoreWinners = new Map<string, Set<'red' | 'blue'>>();
  if (slotIds.length > 0) {
    const [scores, bouts] = await Promise.all([
      supabase.from('match_scores').select('id, winner_side').in('id', slotIds),
      supabase.from('referee_bouts').select('id, winner').in('id', slotIds),
    ]);
    for (const { id, side } of [
      ...rows(scores, 'les scores').map(score => ({ id: score.id, side: score.winner_side })),
      ...rows(bouts, 'les combats arbitrés').map(bout => ({ id: bout.id, side: bout.winner })),
    ]) {
      if (side !== 'red' && side !== 'blue') continue;
      scoreWinners.set(id, (scoreWinners.get(id) ?? new Set()).add(side));
    }
  }

  const summary: ProgressionSummary = { created: 0, updated: 0, warnings: [] };
  let nextMatchNumber = Math.max(0, ...matches.map(match => Number(match.match_number) || 0)) + 1;

  for (const bracket of brackets) {
    const data = bracket.bracket_data;
    if (!Array.isArray(data?.rounds) || !Array.isArray(data?.participants)) continue;
    // Brackets without a Kyorugi category belong to another discipline.
    const { categoryId } = resolveLegacyKyorugiCategoryId(bracket.category_name, categories);
    if (!categoryId) continue;

    const slotOutcomes: Record<string, MatchOutcomeRecord> = {};
    for (const slot of slots) {
      const sides = scoreWinners.get(slot.id);
      if (slot.bracket_id !== bracket.id || !slot.match_id || sides?.size !== 1) continue;
      slotOutcomes[slot.match_id] = {
        winner_side: [...sides][0],
        red_name: slot.red_athlete ?? '',
        blue_name: slot.blue_athlete ?? '',
      };
    }

    const plan = planKyorugiProgression(data, competitionId, categoryId, matches, slotOutcomes, nextMatchNumber);
    nextMatchNumber = plan.nextMatchNumber;
    summary.warnings.push(...plan.warnings.map(warning => `${bracket.category_name} : ${warning}`));

    if (plan.inserts.length > 0) {
      const { data: inserted, error } = await supabase
        .from('kyorugi_matches')
        .upsert(plan.inserts.map(({ bracket_match_id: _id, ...row }) => row), { onConflict: 'id', ignoreDuplicates: true })
        .select('id');
      if (error) summary.warnings.push(`${bracket.category_name} : combat suivant non créé (${error.message})`);
      summary.created += inserted?.length ?? 0;
    }

    for (const update of plan.updates) {
      // The filters refuse the change if scoring started since the read.
      const { data: changed, error } = await supabase
        .from('kyorugi_matches')
        .update(update.values)
        .eq('id', update.id)
        .eq('match_status', update.expectedStatus)
        .is('winner_side', null)
        .or('red_score.is.null,red_score.eq.0')
        .or('blue_score.is.null,blue_score.eq.0')
        .or('red_penalties.is.null,red_penalties.eq.0')
        .or('blue_penalties.is.null,blue_penalties.eq.0')
        .or('duration_secs.is.null,duration_secs.eq.0')
        .or('win_method.is.null,win_method.eq.')
        .select('id')
        .maybeSingle();
      if (error || !changed) {
        summary.warnings.push(`${bracket.category_name} : un combat suivant doit être vérifié`);
      } else {
        summary.updated += 1;
      }
    }
  }

  return summary;
}
