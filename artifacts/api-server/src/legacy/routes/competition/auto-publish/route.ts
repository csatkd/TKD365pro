// @ts-nocheck -- ported as-is from the original Next.js app (which built with ignoreBuildErrors)
'use server';
import { NextRequest, NextResponse } from '../../../next-server';
import { createClient } from '../../../supabaseServer';

/**
 * POST /api/competition/auto-publish
 * Automatically publishes competition results to federation-results-publisher
 * and sends notifications to all athletes and clubs.
 *
 * Body: { competition_id: string, published_by?: string }
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { competition_id, published_by } = body;

    if (!competition_id) {
      return NextResponse.json({ success: false, error: 'competition_id is required' }, { status: 400 });
    }

    const supabase = await createClient();

    // ── 1. Fetch competition details ──────────────────────────────────────────
    const { data: competition, error: compError } = await supabase
      .from('competitions')
      .select('id, name, date_start, city, status')
      .eq('id', competition_id)
      .single();

    if (compError || !competition) {
      return NextResponse.json({ success: false, error: 'Competition not found' }, { status: 404 });
    }

    const { data: workflowState, error: workflowError } = await supabase
      .from('competition_workflow_states')
      .select('phase')
      .eq('competition_id', competition_id)
      .maybeSingle();
    if (workflowError) {
      return NextResponse.json({ success: false, error: 'Unable to verify official publication phase' }, { status: 500 });
    }
    if (workflowState?.phase !== 'published') {
      return NextResponse.json(
        { success: false, error: 'Official results publication must pass through the workflow gate first' },
        { status: 409 }
      );
    }

    // ── 2. Fetch all final results for this competition ───────────────────────
    const { data: results, error: resultsError } = await supabase
      .from('competition_final_results')
      .select('id, athlete_id, athlete_name, athlete_club, category_name, event_type, final_rank, medal, ranking_points_awarded, ranking_delta')
      .eq('competition_id', competition_id)
      .order('final_rank');

    if (resultsError) {
      return NextResponse.json({ success: false, error: resultsError.message }, { status: 500 });
    }

    const allResults = results ?? [];

    // ── 3. Upsert into competition_results_publications ───────────────────────
    const { error: pubError } = await supabase
      .from('competition_results_publications')
      .upsert(
        {
          competition_id,
          published_by: published_by ?? null,
          published_at: new Date().toISOString(),
          total_athletes: allResults.length,
          categories_count: new Set(allResults.map((r) => `${r.category_name}__${r.event_type}`)).size,
          pub_status: 'published',
        },
        { onConflict: 'competition_id' }
      );

    if (pubError) {
      console.error('Publication upsert error:', pubError);
      // Non-blocking — continue with notifications
    }

    // ── 4. Update competition status to terminée ─────────────────────────────
    await supabase
      .from('competitions')
      .update({ status: 'terminée' })
      .eq('id', competition_id);

    // ── 5. Build in-app notifications for athletes ────────────────────────────
    const athleteNotifRows = allResults
      .filter((r) => r.athlete_id)
      .map((r) => ({
        user_id: r.athlete_id,
        title: r.medal
          ? `🏅 Résultats officiels publiés — ${competition.name}`
          : `📋 Résultats publiés — ${competition.name}`,
        message: `Catégorie ${r.category_name} : ${r.final_rank}${r.final_rank === 1 ? 'er' : 'ème'} place${
          r.medal
            ? ` — Médaille ${r.medal === 'gold' ? "d'Or 🥇" : r.medal === 'silver' ? "d'Argent 🥈" : "de Bronze 🥉"}`
            : ''
        }. Points classement : ${(r.ranking_delta ?? 0) > 0 ? '+' : ''}${r.ranking_delta ?? 0}`,
        type: r.medal ? 'achievement' : 'info',
        is_read: false,
        created_at: new Date().toISOString(),
      }));

    if (athleteNotifRows.length > 0) {
      await supabase.from('notifications').insert(athleteNotifRows);
    }

    // ── 6. Build club-level notifications ─────────────────────────────────────
    // Group medals by club to send one summary notification per club
    const clubMedalMap: Record<string, { gold: number; silver: number; bronze: number; athletes: number }> = {};
    allResults.forEach((r) => {
      const club = r.athlete_club ?? 'Inconnu';
      if (!clubMedalMap[club]) clubMedalMap[club] = { gold: 0, silver: 0, bronze: 0, athletes: 0 };
      clubMedalMap[club].athletes++;
      if (r.medal === 'gold') clubMedalMap[club].gold++;
      else if (r.medal === 'silver') clubMedalMap[club].silver++;
      else if (r.medal === 'bronze') clubMedalMap[club].bronze++;
    });

    // Fetch club manager user IDs to send them notifications
    const clubNames = Object.keys(clubMedalMap);
    if (clubNames.length > 0) {
      const { data: clubProfiles } = await supabase
        .from('profiles')
        .select('id, club_name')
        .eq('role', 'club')
        .in('club_name', clubNames);

      if (clubProfiles && clubProfiles.length > 0) {
        const clubNotifRows = clubProfiles.map((cp) => {
          const stats = clubMedalMap[cp.club_name ?? ''] ?? { gold: 0, silver: 0, bronze: 0, athletes: 0 };
          const totalMedals = stats.gold + stats.silver + stats.bronze;
          return {
            user_id: cp.id,
            title: `🏆 Résultats officiels — ${competition.name}`,
            message: `Votre club a participé avec ${stats.athletes} athlète(s). Bilan médailles : 🥇${stats.gold} 🥈${stats.silver} 🥉${stats.bronze} (${totalMedals} médaille(s) au total).`,
            type: totalMedals > 0 ? 'achievement' : 'info',
            is_read: false,
            created_at: new Date().toISOString(),
          };
        });
        if (clubNotifRows.length > 0) {
          await supabase.from('notifications').insert(clubNotifRows);
        }
      }
    }

    // ── 7. Mark all results as notification_sent ──────────────────────────────
    const resultIds = allResults.map((r) => r.id);
    if (resultIds.length > 0) {
      await supabase
        .from('competition_final_results')
        .update({ notification_sent: true })
        .in('id', resultIds);
    }

    // ── 8. Log workflow step completion ───────────────────────────────────────
    await supabase.from('competition_workflow_notifications').insert({
      competition_id,
      step: 'results',
      triggered_by: published_by ?? null,
      triggered_at: new Date().toISOString(),
      recipients_count: athleteNotifRows.length,
      notification_type: 'auto_publish',
    }).select();

    return NextResponse.json({
      success: true,
      published: true,
      athletes_notified: athleteNotifRows.length,
      clubs_notified: clubNames.length,
      competition_name: competition.name,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
