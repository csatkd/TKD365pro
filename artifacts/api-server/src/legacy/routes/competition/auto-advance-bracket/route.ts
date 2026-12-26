// @ts-nocheck -- ported as-is from the original Next.js app (which built with ignoreBuildErrors)
'use server';
import { NextRequest, NextResponse } from '../../../next-server';
import { createClient } from '../../../supabaseServer';
import { resolveBracketProgression } from '@workspace/api-zod';
import { syncKyorugiProgression } from '../sync-kyorugi-progression/sync';

function isResolvedName(name: string | null | undefined): boolean {
  return Boolean(name?.trim()) &&
    !/^(?:vainqueur|perdant|winner|loser|tbd|à déterminer|a determiner)\b/i.test(name.trim());
}

async function nextProgressionSchedule(
  supabase: Awaited<ReturnType<typeof createClient>>,
  competitionId: string,
  redName: string,
  blueName: string,
  recoveryIntervalMinutes: number,
  breakBetweenMatchesMinutes: number,
) {
  const { data: slots, error } = await supabase
    .from('tatami_match_slots')
    .select('tatami_number, scheduled_time, duration_minutes, red_athlete, blue_athlete, slot_status')
    .eq('competition_id', competitionId)
    .neq('slot_status', 'cancelled');
  if (error) throw new Error(`Impossible de calculer le prochain créneau : ${error.message}`);

  const activeSlots = slots ?? [];
  const { data: sessions } = await supabase
    .from('tatami_sessions')
    .select('tatami_number')
    .eq('competition_id', competitionId);
  const tatamiNumbers = [...new Set(
    (sessions ?? []).map(session => Number(session.tatami_number)).filter(Number.isFinite),
  )].sort((a, b) => a - b);
  const availableTatamis = tatamiNumbers.length
    ? tatamiNumbers
    : [...new Set(activeSlots.map(slot => Number(slot.tatami_number)).filter(Number.isFinite))].sort((a, b) => a - b);
  if (!availableTatamis.length) availableTatamis.push(1);

  const now = Date.now();
  let chosen: { tatami_number: number; scheduled_time: number } | null = null;
  for (const tatamiNumber of availableTatamis) {
    const sameTatami = activeSlots.filter(slot => Number(slot.tatami_number) === tatamiNumber);
    const lastEnd = sameTatami.reduce((latest, slot) => {
      const start = Date.parse(slot.scheduled_time);
      if (!Number.isFinite(start)) return latest;
      const end = start + Math.max(1, Number(slot.duration_minutes) || 12) * 60_000;
      return Math.max(latest, end);
    }, now);
    let candidate = lastEnd + breakBetweenMatchesMinutes * 60_000;

    for (const name of [redName, blueName]) {
      const lastAthleteEnd = activeSlots.reduce((latest, slot) => {
        if (slot.red_athlete !== name && slot.blue_athlete !== name) return latest;
        const start = Date.parse(slot.scheduled_time);
        if (!Number.isFinite(start)) return latest;
        return Math.max(latest, start + Math.max(1, Number(slot.duration_minutes) || 12) * 60_000);
      }, 0);
      if (lastAthleteEnd) candidate = Math.max(candidate, lastAthleteEnd + recoveryIntervalMinutes * 60_000);
    }

    if (!chosen || candidate < chosen.scheduled_time) {
      chosen = { tatami_number: tatamiNumber, scheduled_time: candidate };
    }
  }

  if (!chosen) throw new Error('Aucun tatami disponible pour le prochain match.');
  return {
    tatami_number: chosen.tatami_number,
    scheduled_time: new Date(chosen.scheduled_time).toISOString(),
  };
}

async function advanceDoubleElimination(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  competitionId: string,
  boutId: string,
  winnerSide: 'red' | 'blue',
  redAthleteName?: string | null,
  blueAthleteName?: string | null,
) {
  const { data: currentSlot, error: currentSlotError } = await supabase
    .from('tatami_match_slots')
    .select('id, competition_id, bracket_id, category_name, match_id, red_athlete, blue_athlete, round_name, slot_status')
    .eq('id', boutId)
    .eq('competition_id', competitionId)
    .maybeSingle();
  if (currentSlotError) {
    return NextResponse.json(
      { success: false, error: `Impossible de retrouver le créneau noté : ${currentSlotError.message}` },
      { status: 500 },
    );
  }
  if (!currentSlot?.bracket_id || !currentSlot.match_id) return null;

  const { data: bracket, error: bracketError } = await supabase
    .from('competition_brackets')
    .select('id, bracket_type, bracket_data')
    .eq('id', currentSlot.bracket_id)
    .eq('competition_id', competitionId)
    .maybeSingle();
  if (bracketError) {
    return NextResponse.json(
      { success: false, error: `Impossible de lire le tableau : ${bracketError.message}` },
      { status: 500 },
    );
  }
  if (
    bracket?.bracket_type !== 'double_elimination' &&
    bracket?.bracket_data?.bracket_type !== 'double_elimination'
  ) return null;

  const normalized = (value: string | null | undefined) => value?.trim().toLocaleLowerCase() ?? '';
  if (
    (redAthleteName && normalized(redAthleteName) !== normalized(currentSlot.red_athlete)) ||
    (blueAthleteName && normalized(blueAthleteName) !== normalized(currentSlot.blue_athlete))
  ) {
    return NextResponse.json(
      { success: false, error: 'Les noms transmis ne correspondent pas aux deux athlètes du créneau.' },
      { status: 409 },
    );
  }

  if (currentSlot.slot_status !== 'completed') {
    return NextResponse.json(
      { success: false, error: 'Le score doit être enregistré et le créneau clôturé avant la progression.' },
      { status: 409 },
    );
  }

  const bracketData = bracket.bracket_data;
  if (!Array.isArray(bracketData?.rounds)) {
    return NextResponse.json({ success: false, error: 'La structure du tableau est invalide.' }, { status: 422 });
  }

  const { data: bracketSlots, error: slotsError } = await supabase
    .from('tatami_match_slots')
    .select('id, match_id, red_athlete, blue_athlete, slot_status, tatami_number, scheduled_time, duration_minutes, notes')
    .eq('competition_id', competitionId)
    .eq('bracket_id', currentSlot.bracket_id);
  if (slotsError) {
    return NextResponse.json(
      { success: false, error: `Impossible de lire les créneaux du tableau : ${slotsError.message}` },
      { status: 500 },
    );
  }

  const slotList = bracketSlots ?? [];
  const slotIds = slotList.map(slot => slot.id);
  const [scoreQuery, boutQuery] = slotIds.length
    ? await Promise.all([
        supabase.from('match_scores').select('id, winner_side').in('id', slotIds),
        supabase.from('referee_bouts').select('id, winner').in('id', slotIds),
      ])
    : [{ data: [], error: null }, { data: [], error: null }];
  if (scoreQuery.error && boutQuery.error) {
    return NextResponse.json(
      { success: false, error: 'Impossible de vérifier les résultats enregistrés pour ce tableau.' },
      { status: 500 },
    );
  }

  const winnerBySlotId = new Map<string, 'red' | 'blue'>();
  const conflictingScores = new Set<string>();
  const recordWinner = (id: string, side: 'red' | 'blue') => {
    const previous = winnerBySlotId.get(id);
    if (previous && previous !== side) conflictingScores.add(id);
    else winnerBySlotId.set(id, side);
  };
  for (const score of scoreQuery.data ?? []) {
    if (score.winner_side === 'red' || score.winner_side === 'blue') {
      recordWinner(score.id, score.winner_side);
    }
  }
  for (const bout of boutQuery.data ?? []) {
    if (bout.winner === 'red' || bout.winner === 'blue') {
      recordWinner(bout.id, bout.winner);
    }
  }
  if (conflictingScores.size > 0) {
    return NextResponse.json(
      { success: false, error: 'Les sources de score se contredisent; le tableau n’a pas avancé.' },
      { status: 409 },
    );
  }
  const storedWinner = winnerBySlotId.get(currentSlot.id);
  if (storedWinner !== winnerSide) {
    return NextResponse.json(
      { success: false, error: 'Le résultat transmis ne correspond pas au score enregistré.' },
      { status: 409 },
    );
  }

  const slotsByMatchId = new Map(slotList.map(slot => [slot.match_id, slot]));
  const outcomes = {};
  for (const slot of slotList) {
    if (slot.slot_status !== 'completed') continue;
    const result = winnerBySlotId.get(slot.id);
    if (!result || !slot.match_id) continue;
    outcomes[slot.match_id] = {
      winner_side: result,
      red_name: slot.red_athlete,
      blue_name: slot.blue_athlete,
    };
  }

  const progression = resolveBracketProgression(bracketData, outcomes);
  let advancedMatches = 0;
  let cancelledResets = 0;

  for (const resolved of progression) {
    const targetSlot = slotsByMatchId.get(resolved.match.match_id);
    if (!targetSlot || targetSlot.slot_status === 'completed' || targetSlot.id === currentSlot.id) continue;

    if (resolved.match.conditional_on_match_id && resolved.condition_known && !resolved.active) {
      if (
        targetSlot.slot_status !== 'cancelled' ||
        !targetSlot.notes?.includes('finale de remise non requise')
      ) {
        const { error: cancelError } = await supabase
          .from('tatami_match_slots')
          .update({
            slot_status: 'cancelled',
            notes: 'Double élimination — finale de remise non requise',
          })
          .eq('id', targetSlot.id)
          .eq('competition_id', competitionId)
          .eq('slot_status', targetSlot.slot_status)
          .neq('slot_status', 'completed');
        if (cancelError) {
          return NextResponse.json(
            { success: false, error: `Impossible de fermer la finale conditionnelle : ${cancelError.message}` },
            { status: 500 },
          );
        }
        cancelledResets += 1;
      }
      continue;
    }

    if (!resolved.active || !resolved.ready || !resolved.red || !resolved.blue) continue;
    if (!isResolvedName(resolved.red.name) || !isResolvedName(resolved.blue.name)) continue;

    const namesChanged =
      targetSlot.red_athlete !== resolved.red.name ||
      targetSlot.blue_athlete !== resolved.blue.name;
    const needsActivation = targetSlot.slot_status === 'cancelled';
    if (!namesChanged && !needsActivation) continue;

    const recoveryIntervalMinutes = Number(currentSlot.notes?.match(/Récupération min\.?\s*(\d+)/i)?.[1]) || 30;
    const breakBetweenMatchesMinutes = Number(currentSlot.notes?.match(/Pause\s*(\d+)/i)?.[1]) || 3;
    const schedule = needsActivation || !isResolvedName(targetSlot.red_athlete) || !isResolvedName(targetSlot.blue_athlete)
      ? await nextProgressionSchedule(
          supabase,
          competitionId,
          resolved.red.name,
          resolved.blue.name,
          recoveryIntervalMinutes,
          breakBetweenMatchesMinutes,
        )
      : null;
    const payload = {
      red_athlete: resolved.red.name,
      blue_athlete: resolved.blue.name,
      slot_status: 'scheduled',
      notes: `Double élimination — participants confirmés — Récupération min. ${recoveryIntervalMinutes} min — Pause ${breakBetweenMatchesMinutes} min`,
      ...(schedule ? schedule : {}),
    };
    const { data: updatedSlot, error: updateError } = await supabase
      .from('tatami_match_slots')
      .update(payload)
      .eq('id', targetSlot.id)
      .eq('competition_id', competitionId)
      .eq('slot_status', targetSlot.slot_status)
      .select('id')
      .maybeSingle();
    if (updateError) {
      return NextResponse.json(
        { success: false, error: `Impossible d’activer le match suivant : ${updateError.message}` },
        { status: 500 },
      );
    }
    if (!updatedSlot) {
      const { data: afterRace, error: verifyError } = await supabase
        .from('tatami_match_slots')
        .select('red_athlete, blue_athlete, slot_status')
        .eq('id', targetSlot.id)
        .maybeSingle();
      if (verifyError) {
        return NextResponse.json(
          { success: false, error: `Impossible de vérifier l’avancement simultané : ${verifyError.message}` },
          { status: 500 },
        );
      }
      if (
        afterRace?.red_athlete !== resolved.red.name ||
        afterRace?.blue_athlete !== resolved.blue.name ||
        afterRace?.slot_status !== 'scheduled'
      ) {
        return NextResponse.json(
          { success: false, error: 'Le match suivant a été modifié simultanément; vérifiez le tableau avant de continuer.' },
          { status: 409 },
        );
      }
    }
    advancedMatches += 1;
  }

  await supabase.from('competition_workflow_audit_log').insert({
    competition_id: competitionId,
    from_step: 'scoring',
    to_step: 'scoring',
    transitioned_by: userId,
    transitioned_at: new Date().toISOString(),
    notes: `Progression double élimination après ${currentSlot.match_id}`,
    prerequisites_checked: {},
    metadata: {
      bracket_id: currentSlot.bracket_id,
      match_id: currentSlot.match_id,
      winner_side: winnerSide,
      advanced_matches: advancedMatches,
      cancelled_resets: cancelledResets,
    },
  });

  return NextResponse.json({
    success: true,
    advanced: true,
    match_id: currentSlot.match_id,
    advanced_matches: advancedMatches,
    cancelled_resets: cancelledResets,
    message: advancedMatches > 0
      ? `${advancedMatches} match(s) du tableau des gagnants/perdants mis à jour`
      : 'Résultat enregistré; les prochains matchs restent en attente des résultats nécessaires',
  });
}

/**
 * POST /api/competition/auto-advance-bracket
 *
 * When a referee_bout is finalized (status = 'completed' with a winner),
 * this route:
 *  1. Finds the matching bracket_match for this bout (by competition, category, round, athletes)
 *  2. Marks that bracket_match as completed with the winner
 *  3. Advances the winner to the next bracket_match (next_match_id)
 *  4. Updates the next match's athlete slot (athlete1_name or athlete2_name)
 *  5. Returns the updated bracket state for real-time UI refresh
 *
 * Body: {
 *   competition_id: string,
 *   bout_id: string,
 *   winner: 'red' | 'blue',
 *   red_athlete_name: string | null,
 *   blue_athlete_name: string | null,
 *   category_name: string | null,
 *   round_number?: number | null,
 * }
 */

async function advanceBracket(req: NextRequest, body: any) {
  try {
    const {
      competition_id,
      bout_id,
      winner,
      red_athlete_name,
      blue_athlete_name,
      category_name,
      round_number,
    } = body as {
      competition_id: string;
      bout_id: string;
      winner: 'red' | 'blue';
      red_athlete_name: string | null;
      blue_athlete_name: string | null;
      category_name: string | null;
      round_number?: number | null;
    };

    if (!competition_id || !bout_id || !winner) {
      return NextResponse.json(
        { success: false, error: 'competition_id, bout_id et winner sont requis' },
        { status: 400 }
      );
    }

    if (winner !== 'red' && winner !== 'blue') {
      return NextResponse.json(
        { success: false, error: 'winner doit être "red" ou "blue"' },
        { status: 400 }
      );
    }

    const supabase = await createClient();

    // Auth check
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ success: false, error: 'Non authentifié' }, { status: 401 });
    }

    const doubleEliminationResponse = await advanceDoubleElimination(
      supabase,
      user.id,
      competition_id,
      bout_id,
      winner,
      red_athlete_name,
      blue_athlete_name,
    );
    if (doubleEliminationResponse) return doubleEliminationResponse;

    const winnerName = winner === 'red' ? red_athlete_name : blue_athlete_name;
    const loserName = winner === 'red' ? blue_athlete_name : red_athlete_name;

    if (!winnerName) {
      return NextResponse.json(
        { success: false, error: 'Nom du vainqueur introuvable' },
        { status: 400 }
      );
    }

    // ── Step 1: Find the bracket_match linked to this bout ────────────────────
    let bracketMatch: {
      id: string;
      next_match_id: string | null;
      athlete1_name: string | null;
      athlete2_name: string | null;
      status: string;
      round_number: number | null;
    } | null = null;

    // Try matching by bout_id column first (if column exists)
    const { data: byBoutId } = await supabase
      .from('bracket_matches')
      .select('id, next_match_id, athlete1_name, athlete2_name, status, round_number')
      .eq('competition_id', competition_id)
      .eq('bout_id', bout_id)
      .maybeSingle();

    if (byBoutId) {
      bracketMatch = byBoutId;
    } else {
      // Fallback: match by category + round + athlete names
      let query = supabase
        .from('bracket_matches')
        .select('id, next_match_id, athlete1_name, athlete2_name, status, round_number')
        .eq('competition_id', competition_id)
        .neq('status', 'completed');

      if (category_name) query = query.eq('category_name', category_name);
      if (Number.isInteger(round_number)) query = query.eq('round_number', round_number);

      const { data: candidates } = await query.limit(20);

      if (candidates && candidates.length > 0) {
        const redName = red_athlete_name?.trim().toLowerCase();
        const blueName = blue_athlete_name?.trim().toLowerCase();

        // Exact match first
        bracketMatch = candidates.find(m => {
          const a1 = m.athlete1_name?.trim().toLowerCase();
          const a2 = m.athlete2_name?.trim().toLowerCase();
          return (
            (a1 === redName && a2 === blueName) ||
            (a1 === blueName && a2 === redName)
          );
        }) ?? null;

        // Partial name match fallback
        if (!bracketMatch && redName && blueName) {
          bracketMatch = candidates.find(m => {
            const a1 = m.athlete1_name?.trim().toLowerCase() ?? '';
            const a2 = m.athlete2_name?.trim().toLowerCase() ?? '';
            return (
              (a1.includes(redName) || redName.includes(a1)) &&
              (a2.includes(blueName) || blueName.includes(a2))
            ) || (
              (a1.includes(blueName) || blueName.includes(a1)) &&
              (a2.includes(redName) || redName.includes(a2))
            );
          }) ?? null;
        }
      }
    }

    if (!bracketMatch) {
      // No bracket match found — non-blocking, bout may not be linked to bracket
      return NextResponse.json({
        success: true,
        advanced: false,
        message: 'Aucun match de bracket correspondant trouvé — avancement ignoré',
        winner_name: winnerName,
      });
    }

    // ── Step 2: Mark current bracket_match as completed ───────────────────────
    const { error: updateCurrentError } = await supabase
      .from('bracket_matches')
      .update({
        status: 'completed',
        winner_name: winnerName,
        loser_name: loserName,
        completed_at: new Date().toISOString(),
      })
      .eq('id', bracketMatch.id);

    if (updateCurrentError) {
      return NextResponse.json(
        { success: false, error: `Erreur mise à jour match courant: ${updateCurrentError.message}` },
        { status: 500 }
      );
    }

    // ── Step 3: Advance winner to next match ──────────────────────────────────
    let nextMatchUpdated = false;
    const nextMatchId: string | null = bracketMatch.next_match_id;

    if (nextMatchId) {
      const { data: nextMatch, error: nextFetchError } = await supabase
        .from('bracket_matches')
        .select('id, athlete1_name, athlete2_name, status')
        .eq('id', nextMatchId)
        .single();

      if (!nextFetchError && nextMatch) {
        // Place winner in the first empty slot
        const isSlot1Empty = !nextMatch.athlete1_name || nextMatch.athlete1_name === 'À déterminer';
        const updatePayload = isSlot1Empty
          ? { athlete1_name: winnerName, status: 'pending' }
          : { athlete2_name: winnerName, status: 'pending' };

        const { error: nextUpdateError } = await supabase
          .from('bracket_matches')
          .update(updatePayload)
          .eq('id', nextMatchId);

        if (!nextUpdateError) {
          nextMatchUpdated = true;
        }
      }
    }

    // ── Step 4: Log the advancement ───────────────────────────────────────────
    await supabase.from('competition_workflow_audit_log').insert({
      competition_id,
      from_step: 'scoring',
      to_step: 'scoring',
      transitioned_by: user.id,
      transitioned_at: new Date().toISOString(),
      notes: `Avancement automatique bracket: ${winnerName} avancé depuis le tour ${bracketMatch.round_number ?? 'inconnu'}`,
      prerequisites_checked: {},
      metadata: {
        bout_id,
        bracket_match_id: bracketMatch.id,
        winner_name: winnerName,
        loser_name: loserName,
        next_match_id: nextMatchId,
        next_match_updated: nextMatchUpdated,
      },
    }).then(() => {}); // non-blocking

    return NextResponse.json({
      success: true,
      advanced: true,
      bracket_match_id: bracketMatch.id,
      winner_name: winnerName,
      next_match_id: nextMatchId,
      next_match_updated: nextMatchUpdated,
      message: nextMatchUpdated
        ? `${winnerName} avancé au prochain tour`
        : `Match complété — ${winnerName} vainqueur${!nextMatchId ? ' (finale)' : ''}`,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Erreur interne du serveur';
    console.error('[auto-advance-bracket] Error:', message);
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({})) as { competition_id?: string };
  const response = await advanceBracket(req, body);
  if (response.ok) {
    // A tatami result also creates the next bout shown on the Kyorugi screens.
    try {
      const progression = await syncKyorugiProgression(await createClient(), body.competition_id);
      if (progression.warnings.length) {
        console.warn('[auto-advance-bracket] Kyorugi progression:', progression.warnings.join(' ; '));
        return NextResponse.json({
          ...(await response.json()),
          progression_warnings: progression.warnings,
        }, { status: response.status });
      }
    } catch (err) {
      const warning = err instanceof Error ? err.message : 'Synchronisation du tour suivant impossible';
      console.error('[auto-advance-bracket] Kyorugi progression failed:', warning);
      return NextResponse.json({
        ...(await response.json()),
        progression_warnings: [warning],
      }, { status: response.status });
    }
  }
  return response;
}
