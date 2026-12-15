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
      .eq('publish_status', 'published')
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
        type: 'competition',
        is_read: false,
        created_at: new Date().toISOString(),
      }));

    if (athleteNotifRows.length > 0) {
      const { error: athleteNotificationError } = await supabase.from('notifications').insert(athleteNotifRows);
      if (athleteNotificationError) {
        return NextResponse.json(
          { success: false, error: `Unable to save athlete notifications: ${athleteNotificationError.message}` },
          { status: 500 }
        );
      }
    }

    // ── 6. Build club-level notifications ─────────────────────────────────────
    const { data: previousClubMedalNotification, error: previousClubNotificationError } = await supabase
      .from('competition_workflow_notifications')
      .select('id')
      .eq('competition_id', competition_id)
      .eq('step', 'results')
      .eq('notification_type', 'club_medal_summary')
      .limit(1);
    if (previousClubNotificationError) {
      return NextResponse.json(
        { success: false, error: 'Unable to check whether club medal notifications were already sent.' },
        { status: 500 }
      );
    }

    const clubMedalNotificationAlreadySent = (previousClubMedalNotification ?? []).length > 0;
    const medalResults = allResults.filter((result) => ['gold', 'silver', 'bronze'].includes(result.medal));
    const athleteIds = [...new Set(medalResults.map((result) => result.athlete_id).filter(Boolean))];
    const { data: athleteProfiles, error: athleteProfilesError } = athleteIds.length
      ? await supabase.from('user_profiles').select('id, club_id').in('id', athleteIds)
      : { data: [], error: null };
    if (athleteProfilesError) {
      return NextResponse.json(
        { success: false, error: `Unable to match medalists to their clubs: ${athleteProfilesError.message}` },
        { status: 500 }
      );
    }

    const clubNames = [...new Set(medalResults.map((result) => result.athlete_club?.trim()).filter(Boolean))];
    const { data: clubs, error: clubsError } = clubNames.length
      ? await supabase.from('clubs').select('id, name').in('name', clubNames)
      : { data: [], error: null };
    if (clubsError) {
      return NextResponse.json(
        { success: false, error: `Unable to find medalist clubs: ${clubsError.message}` },
        { status: 500 }
      );
    }

    const normalizeClubName = (value: string | null | undefined) => (value ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
      .toLocaleLowerCase();
    const athleteClubIds = new Map((athleteProfiles ?? []).map((profile) => [profile.id, profile.club_id]));
    const clubIdByName = new Map((clubs ?? []).map((club) => [normalizeClubName(club.name), club.id]));
    const clubNameById = new Map((clubs ?? []).map((club) => [club.id, club.name]));
    const clubMedalMap = new Map<string, { gold: number; silver: number; bronze: number }>();
    let clubAccountsNotified = 0;
    let clubsNotified = 0;

    for (const result of medalResults) {
      const clubId =
        (result.athlete_id ? athleteClubIds.get(result.athlete_id) : null) ??
        clubIdByName.get(normalizeClubName(result.athlete_club));
      if (!clubId) continue;

      const stats = clubMedalMap.get(clubId) ?? { gold: 0, silver: 0, bronze: 0 };
      if (result.medal === 'gold') stats.gold++;
      if (result.medal === 'silver') stats.silver++;
      if (result.medal === 'bronze') stats.bronze++;
      clubMedalMap.set(clubId, stats);
    }

    let clubNotifRows: Array<Record<string, unknown>> = [];
    if (!clubMedalNotificationAlreadySent && clubMedalMap.size > 0) {
      const { data: clubProfiles, error: clubProfilesError } = await supabase
        .from('user_profiles')
        .select('id, club_id')
        .eq('role', 'club')
        .in('club_id', [...clubMedalMap.keys()]);
      if (clubProfilesError) {
        return NextResponse.json(
          { success: false, error: `Unable to find accounts for medalist clubs: ${clubProfilesError.message}` },
          { status: 500 }
        );
      }

      clubAccountsNotified = clubProfiles?.length ?? 0;
      clubsNotified = new Set((clubProfiles ?? []).map((profile) => profile.club_id).filter(Boolean)).size;
      clubNotifRows = (clubProfiles ?? []).map((profile) => {
        const stats = clubMedalMap.get(profile.club_id) ?? { gold: 0, silver: 0, bronze: 0 };
        const totalMedals = stats.gold + stats.silver + stats.bronze;
        const clubName = clubNameById.get(profile.club_id) ?? 'Votre club';
        return {
          user_id: profile.id,
          title: `🏅 Médailles officielles — ${competition.name}`,
          message: `${clubName} a remporté ${totalMedals} médaille(s). Bilan : 🥇 ${stats.gold} or, 🥈 ${stats.silver} argent, 🥉 ${stats.bronze} bronze.`,
          type: 'competition',
          is_read: false,
          created_at: new Date().toISOString(),
        };
      });

      if (clubNotifRows.length > 0) {
        const { error: clubNotificationError } = await supabase.from('notifications').insert(clubNotifRows);
        if (clubNotificationError) {
          return NextResponse.json(
            { success: false, error: `Unable to save club medal notifications: ${clubNotificationError.message}` },
            { status: 500 }
          );
        }
      }
    }

    // ── 7. Mark all results as notification_sent ──────────────────────────────
    const resultIds = allResults.map((r) => r.id);
    if (resultIds.length > 0) {
      const { error: notificationSentError } = await supabase
        .from('competition_final_results')
        .update({ notification_sent: true })
        .in('id', resultIds);
      if (notificationSentError) {
        return NextResponse.json(
          { success: false, error: `Notifications were sent, but results could not be marked as notified: ${notificationSentError.message}` },
          { status: 500 }
        );
      }
    }

    // ── 8. Log workflow step completion ───────────────────────────────────────
    const { error: workflowLogError } = await supabase.from('competition_workflow_notifications').insert({
      competition_id,
      step: 'results',
      triggered_by: published_by ?? null,
      triggered_at: new Date().toISOString(),
      recipients_count: athleteNotifRows.length,
      notification_type: 'auto_publish',
    });
    if (workflowLogError) {
      return NextResponse.json(
        { success: false, error: `Notifications were sent, but the workflow log could not be saved: ${workflowLogError.message}` },
        { status: 500 }
      );
    }

    if (!clubMedalNotificationAlreadySent) {
      const { error: clubNotificationLogError } = await supabase.from('competition_workflow_notifications').insert({
        competition_id,
        step: 'results',
        triggered_by: published_by ?? null,
        triggered_at: new Date().toISOString(),
        recipients_count: clubNotifRows.length,
        notification_type: 'club_medal_summary',
      });
      if (clubNotificationLogError) {
        return NextResponse.json(
          { success: false, error: `Club notifications were sent, but their delivery marker could not be saved: ${clubNotificationLogError.message}` },
          { status: 500 }
        );
      }
    }

    return NextResponse.json({
      success: true,
      published: true,
      athletes_notified: athleteNotifRows.length,
      clubs_notified: clubsNotified,
      club_accounts_notified: clubAccountsNotified,
      club_medal_summary_already_sent: clubMedalNotificationAlreadySent,
      competition_name: competition.name,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
