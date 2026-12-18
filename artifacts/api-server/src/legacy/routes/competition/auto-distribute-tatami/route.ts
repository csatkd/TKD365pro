// @ts-nocheck -- ported as-is from the original Next.js app (which built with ignoreBuildErrors)
'use server';
import { NextRequest, NextResponse } from '../../../next-server';
import { createClient } from '../../../supabaseServer';

/**
 * POST /api/competition/auto-distribute-tatami
 *
 * Auto-distributes bracket matches across tatamis by round,
 * calculates time slots, and balances athlete recovery intervals
 * when the competition workflow phase transitions to 'tatami'.
 *
 * Body: {
 *   competition_id: string,
 *   tatami_count?: number,         // default: 3
 *   match_duration_minutes?: number, // default: 12
 *   break_between_matches?: number,  // default: 3
 *   recovery_interval_minutes?: number, // min rest between athlete's matches, default: 30
 *   start_time?: string,           // ISO datetime, default: competition date at 09:00
 * }
 */

interface BracketMatch {
  match_id: string;
  round_number: number;
  round_name: string;
  red: string;
  blue: string;
  red_id?: string;
  blue_id?: string;
  category: string;
  bracket_id: string;
  progression_pending?: boolean;
  conditional_final?: boolean;
  double_elimination?: boolean;
}

interface TatamiSlot {
  competition_id: string;
  bracket_id: string;
  category_name: string;
  match_id: string;
  red_athlete: string;
  blue_athlete: string;
  round_name: string;
  tatami_number: number;
  scheduled_time: string;
  duration_minutes: number;
  slot_status: 'scheduled';
  notes: string;
}

interface DistributionResult {
  category: string;
  bracket_id: string;
  matches_scheduled: number;
  matches_waiting: number;
  rounds: number;
}

// ─── Round-robin distribution across tatamis by round ────────────────────────

/**
 * Distributes matches across tatamis ensuring:
 * 1. All matches of the same round are scheduled before the next round starts
 * 2. Matches within a round are spread across tatamis evenly
 * 3. Athlete recovery intervals are respected (no athlete fights twice within recovery_interval_minutes)
 */
function distributeMatchesAcrossTatamis(
  allMatches: BracketMatch[],
  tatamiCount: number,
  matchDuration: number,
  breakBetweenMatches: number,
  recoveryInterval: number,
  baseTime: Date
): TatamiSlot[] {
  const slots: TatamiSlot[] = [];

  // Group matches by round_number across all categories
  const roundMap = new Map<number, BracketMatch[]>();
  for (const m of allMatches) {
    if (!roundMap.has(m.round_number)) roundMap.set(m.round_number, []);
    roundMap.get(m.round_number)!.push(m);
  }

  const sortedRounds = Array.from(roundMap.keys()).sort((a, b) => a - b);

  // Track next available time per tatami
  const tatamiNextAvailable: Date[] = Array.from({ length: tatamiCount }, () => new Date(baseTime));

  // Track last match end time per athlete (by name, since IDs may be null)
  const athleteLastMatchEnd = new Map<string, Date>();

  for (const roundNum of sortedRounds) {
    const roundMatches = roundMap.get(roundNum)!;

    // Sort matches within round: real matches first (no BYE), then BYE matches
    const realMatches = roundMatches.filter(m =>
      m.red !== 'BYE' && m.blue !== 'BYE' && !m.progression_pending,
    );
    const progressionMatches = roundMatches.filter(m => m.progression_pending);
    const byeMatches = roundMatches.filter(m => m.red === 'BYE' || m.blue === 'BYE');

    // Process real matches with recovery balancing
    const toSchedule = [...realMatches, ...progressionMatches, ...byeMatches];

    for (const match of toSchedule) {
      const isBye = match.red === 'BYE' || match.blue === 'BYE';
      const isProgressionPending = Boolean(match.progression_pending);
      if (isProgressionPending) {
        slots.push({
          competition_id: '',
          bracket_id: match.bracket_id,
          category_name: match.category,
          match_id: match.match_id,
          red_athlete: match.red,
          blue_athlete: match.blue,
          round_name: match.round_name,
          tatami_number: 1,
          scheduled_time: baseTime.toISOString(),
          duration_minutes: matchDuration,
          slot_status: 'cancelled',
          notes: match.conditional_final
            ? 'Double élimination — finale de remise conditionnelle'
            : 'Double élimination — en attente des résultats précédents',
        });
        continue;
      }

      // Find the best tatami: earliest available that also respects athlete recovery
      let bestTatami = 0;
      let bestTime: Date | null = null;

      for (let t = 0; t < tatamiCount; t++) {
        let candidateTime = new Date(tatamiNextAvailable[t]);

        // Check recovery for red athlete
        if (!isBye && !isProgressionPending && match.red && match.red !== 'BYE') {
          const redLastEnd = athleteLastMatchEnd.get(match.red);
          if (redLastEnd) {
            const minStart = new Date(redLastEnd.getTime() + recoveryInterval * 60 * 1000);
            if (candidateTime < minStart) candidateTime = new Date(minStart);
          }
        }

        // Check recovery for blue athlete
        if (!isBye && !isProgressionPending && match.blue && match.blue !== 'BYE') {
          const blueLastEnd = athleteLastMatchEnd.get(match.blue);
          if (blueLastEnd) {
            const minStart = new Date(blueLastEnd.getTime() + recoveryInterval * 60 * 1000);
            if (candidateTime < minStart) candidateTime = new Date(minStart);
          }
        }

        if (bestTime === null || candidateTime < bestTime) {
          bestTime = candidateTime;
          bestTatami = t;
        }
      }

      const slotTime = bestTime!;
      const matchEndTime = new Date(slotTime.getTime() + matchDuration * 60 * 1000);

      // Update tatami availability (add break after match)
      tatamiNextAvailable[bestTatami] = new Date(matchEndTime.getTime() + breakBetweenMatches * 60 * 1000);

      // Update athlete last match end times
      if (!isBye && !isProgressionPending) {
        if (match.red && match.red !== 'BYE') athleteLastMatchEnd.set(match.red, matchEndTime);
        if (match.blue && match.blue !== 'BYE') athleteLastMatchEnd.set(match.blue, matchEndTime);
      }

      const recoveryNote = match.double_elimination
        ? `Double élimination — Round ${roundNum} — Récupération min. ${recoveryInterval} min — Pause ${breakBetweenMatches} min`
        : !isBye
          ? `Round ${roundNum} — Récupération min. ${recoveryInterval} min entre matchs`
          : `Round ${roundNum} — BYE (walkover)`;

      slots.push({
        competition_id: '', // filled by caller
        bracket_id: match.bracket_id,
        category_name: match.category,
        match_id: match.match_id,
        red_athlete: match.red,
        blue_athlete: match.blue,
        round_name: match.round_name,
        tatami_number: bestTatami + 1,
        scheduled_time: slotTime.toISOString(),
        duration_minutes: matchDuration,
        slot_status: isProgressionPending ? 'cancelled' : 'scheduled',
        notes: recoveryNote,
      });
    }
  }

  return slots;
}

// ─── Handler ──────────────────────────────────────────────────────────────────

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      competition_id,
      tatami_count = 3,
      match_duration_minutes = 12,
      break_between_matches = 3,
      recovery_interval_minutes = 30,
      start_time,
    } = body as {
      competition_id: string;
      tatami_count?: number;
      match_duration_minutes?: number;
      break_between_matches?: number;
      recovery_interval_minutes?: number;
      start_time?: string;
    };

    if (!competition_id) {
      return NextResponse.json({ success: false, error: 'competition_id est requis' }, { status: 400 });
    }

    const supabase = await createClient();

    // Auth check
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ success: false, error: 'Non authentifié' }, { status: 401 });
    }

    // 1. Fetch competition details for base time
    const { data: competition } = await supabase
      .from('competitions')
      .select('id, name, date_start')
      .eq('id', competition_id)
      .maybeSingle();

    // Determine base start time
    let baseTime: Date;
    if (start_time) {
      baseTime = new Date(start_time);
    } else if (competition?.date_start) {
      const d = new Date(competition.date_start);
      d.setHours(9, 0, 0, 0);
      baseTime = d;
    } else {
      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);
      tomorrow.setHours(9, 0, 0, 0);
      baseTime = tomorrow;
    }

    // 2. Fetch all competition brackets (generated/approved)
    const { data: brackets, error: bracketsError } = await supabase
      .from('competition_brackets')
      .select('id, category_name, bracket_data, bracket_type, total_participants')
      .eq('competition_id', competition_id)
      .not('bracket_data', 'is', null);

    if (bracketsError) {
      return NextResponse.json({ success: false, error: 'Erreur lors de la récupération des brackets' }, { status: 500 });
    }

    if (!brackets || brackets.length === 0) {
      return NextResponse.json({
        success: false,
        error: 'Aucun bracket trouvé pour cette compétition. Générez d\'abord les tirages.',
      }, { status: 422 });
    }

    // 3. Determine actual tatami count (check tatami_sessions if available)
    let effectiveTatamiCount = tatami_count;
    const { count: sessionTatamiCount } = await supabase
      .from('tatami_sessions')
      .select('tatami_number', { count: 'exact', head: false })
      .eq('competition_id', competition_id);

    if ((sessionTatamiCount ?? 0) > 0) {
      const { data: tatamiNums } = await supabase
        .from('tatami_sessions')
        .select('tatami_number')
        .eq('competition_id', competition_id);
      const uniqueTatamis = new Set((tatamiNums ?? []).map(t => t.tatami_number));
      if (uniqueTatamis.size > 0) effectiveTatamiCount = uniqueTatamis.size;
    }

    // 4. Extract all matches from all brackets
    const allMatches: BracketMatch[] = [];
    const distributionResults: DistributionResult[] = [];
    const skipped: string[] = [];
    const errors: Array<{ category: string; error: string }> = [];

    for (const bracket of brackets) {
      try {
        const bracketData = bracket.bracket_data as {
          bracket_type?: string;
          rounds?: Array<{
            round_number: number;
            round_name: string;
            matches: Array<{
              match_id: string;
              red: string;
              blue: string;
              red_id?: string;
              blue_id?: string;
              red_from_match_id?: string;
              blue_from_match_id?: string;
              conditional_on_match_id?: string;
              winner?: string | null;
            }>;
          }>;
        };

        if (!bracketData?.rounds || bracketData.rounds.length === 0) {
          skipped.push(bracket.category_name);
          continue;
        }

        // Check if slots already exist for this bracket (non-cancelled)
        const { count: existingCount } = await supabase
          .from('tatami_match_slots')
          .select('id', { count: 'exact', head: true })
          .eq('bracket_id', bracket.id)
          .eq('competition_id', competition_id)
          .neq('slot_status', 'cancelled');

        if ((existingCount ?? 0) > 0) {
          skipped.push(bracket.category_name);
          continue;
        }

        let matchCount = 0;
        let waitingCount = 0;
        let roundCount = 0;

        for (const round of bracketData.rounds) {
          for (const match of round.matches) {
            const isDoubleElimination = bracket.bracket_type === 'double_elimination' ||
              bracketData.bracket_type === 'double_elimination';
            const isConditionalFinal = Boolean(match.conditional_on_match_id);
            const hasDependencies = Boolean(match.red_from_match_id || match.blue_from_match_id);
            const progressionPending = isDoubleElimination && (isConditionalFinal || hasDependencies);
            allMatches.push({
              match_id: match.match_id,
              round_number: round.round_number,
              round_name: round.round_name,
              red: match.red,
              blue: match.blue,
              red_id: match.red_id,
              blue_id: match.blue_id,
              category: bracket.category_name,
              bracket_id: bracket.id,
              double_elimination: isDoubleElimination,
              progression_pending: progressionPending,
              conditional_final: isConditionalFinal,
            });
            if (progressionPending) waitingCount++;
            else matchCount++;
          }
          roundCount = Math.max(roundCount, round.round_number);
        }

        distributionResults.push({
          category: bracket.category_name,
          bracket_id: bracket.id,
          matches_scheduled: matchCount,
          matches_waiting: waitingCount,
          rounds: roundCount,
        });
      } catch (err) {
        errors.push({
          category: bracket.category_name,
          error: err instanceof Error ? err.message : 'Erreur de traitement du bracket',
        });
      }
    }

    if (allMatches.length === 0) {
      return NextResponse.json({
        success: true,
        message: skipped.length > 0
          ? `Tous les brackets ont déjà des créneaux planifiés (${skipped.length} catégorie(s) ignorée(s))`
          : 'Aucun match à distribuer',
        generated: [],
        skipped,
        errors,
        total_slots: 0,
      });
    }

    // 5. Distribute matches across tatamis by round with recovery balancing
    const slots = distributeMatchesAcrossTatamis(
      allMatches,
      effectiveTatamiCount,
      match_duration_minutes,
      break_between_matches,
      recovery_interval_minutes,
      baseTime
    );

    // 6. Inject competition_id and insert slots
    const slotsToInsert: TatamiSlot[] = slots.map(s => ({ ...s, competition_id }));

    // Batch insert in chunks of 100
    const CHUNK_SIZE = 100;
    let insertedCount = 0;
    for (let i = 0; i < slotsToInsert.length; i += CHUNK_SIZE) {
      const chunk = slotsToInsert.slice(i, i + CHUNK_SIZE);
      const { error: insertError } = await supabase
        .from('tatami_match_slots')
        .insert(chunk);

      if (insertError) {
        // Log but continue
        console.error('[auto-distribute-tatami] Insert error:', insertError.message);
      } else {
        insertedCount += chunk.length;
      }
    }

    // 7. Build summary per category
    const categorySlotCounts = new Map<string, { tatamis: Set<number>; count: number }>();
    for (const slot of slotsToInsert) {
      if (!categorySlotCounts.has(slot.category_name)) {
        categorySlotCounts.set(slot.category_name, { tatamis: new Set(), count: 0 });
      }
      const entry = categorySlotCounts.get(slot.category_name)!;
      entry.tatamis.add(slot.tatami_number);
      entry.count++;
    }

    const generatedSummary = distributionResults.map(r => ({
      category: r.category,
      matches_scheduled: categorySlotCounts.get(r.category)?.count ?? r.matches_scheduled,
      rounds: r.rounds,
      tatamis_used: Array.from(categorySlotCounts.get(r.category)?.tatamis ?? new Set<number>()).sort((a, b) => a - b),
    }));

    // Calculate schedule window
    const scheduledTimes = slotsToInsert.map(s => new Date(s.scheduled_time).getTime());
    const firstMatch = scheduledTimes.length > 0 ? new Date(Math.min(...scheduledTimes)) : null;
    const lastMatchStart = scheduledTimes.length > 0 ? new Date(Math.max(...scheduledTimes)) : null;
    const lastMatchEnd = lastMatchStart
      ? new Date(lastMatchStart.getTime() + match_duration_minutes * 60 * 1000)
      : null;

    return NextResponse.json({
      success: true,
      message: `${insertedCount} créneaux distribués sur ${effectiveTatamiCount} tatami(s) pour ${generatedSummary.length} catégorie(s)`,
      generated: generatedSummary,
      skipped,
      errors,
      total_slots: insertedCount,
      tatami_count: effectiveTatamiCount,
      recovery_interval_minutes,
      schedule_window: firstMatch && lastMatchEnd ? {
        start: firstMatch.toISOString(),
        end: lastMatchEnd.toISOString(),
        duration_hours: Math.round((lastMatchEnd.getTime() - firstMatch.getTime()) / 3600000 * 10) / 10,
      } : null,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Erreur interne du serveur';
    console.error('[auto-distribute-tatami] Error:', message);
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
