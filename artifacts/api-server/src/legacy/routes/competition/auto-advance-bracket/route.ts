// @ts-nocheck -- ported as-is from the original Next.js app (which built with ignoreBuildErrors)
'use server';
import { NextRequest, NextResponse } from '../../../next-server';
import { createClient } from '../../../supabaseServer';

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

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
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
