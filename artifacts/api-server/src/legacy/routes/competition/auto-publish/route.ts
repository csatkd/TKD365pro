'use server';
import { NextRequest, NextResponse } from '../../../next-server';
import { createClient } from '../../../supabaseServer';
import { getSiteUrl } from '../../../requestContext';
import {
  dispatchClubMedalDeliveries,
  ensureClubMedalDeliveryJournal,
  type ClubMedalDeliveryInput,
} from '../club-medal-deliveries';

/**
 * POST /api/competition/auto-publish
 * Automatically publishes competition results to federation-results-publisher
 * and sends notifications to all athletes and clubs.
 *
 * Body: { competition_id: string, published_by?: string }
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json() as { competition_id?: string; published_by?: string };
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
    try {
      await ensureClubMedalDeliveryJournal(supabase, competition_id);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'The club medal delivery journal is unavailable';
      return NextResponse.json({ success: false, error: message }, { status: 503 });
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
    // competition_id is indexed but not unique. Reuse the latest published row by primary key.
    const { data: publication, error: lookupError } = await supabase
      .from('competition_results_publications')
      .select('id')
      .eq('competition_id', competition_id)
      .eq('pub_status', 'published')
      .order('published_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (lookupError) throw new Error(lookupError.message);

    const { error: pubError } = await supabase
      .from('competition_results_publications')
      .upsert(
        {
          ...(publication ? { id: publication.id } : {}),
          competition_id,
          competition_name: competition.name,
          published_by: published_by ?? null,
          published_at: new Date().toISOString(),
          total_athletes: allResults.length,
          total_categories: new Set(allResults.map((r) => `${r.category_name}__${r.event_type}`)).size,
          pub_status: 'published',
        },
        { onConflict: 'id' }
      );

    if (pubError) throw new Error(pubError.message);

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
    let clubMedalNotificationAlreadySent = false;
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
    const clubIdByName = new Map<string, string | null>();
    for (const club of clubs ?? []) {
      const name = normalizeClubName(club.name);
      clubIdByName.set(name, clubIdByName.has(name) ? null : club.id);
    }
    const clubNameById = new Map((clubs ?? []).map((club) => [club.id, club.name]));
    const clubMedalMap = new Map<string, { gold: number; silver: number; bronze: number }>();
    let clubAccountsNotified = 0;
    let clubsNotified = 0;
    const notifiedIds = new Set<string>();
    const resultClub = new Map<string, string>();

    for (const result of medalResults) {
      const clubId =
        (result.athlete_id ? athleteClubIds.get(result.athlete_id) : null) ??
        clubIdByName.get(normalizeClubName(result.athlete_club));
      if (!clubId) continue;

      resultClub.set(result.id, clubId);
      const stats = clubMedalMap.get(clubId) ?? { gold: 0, silver: 0, bronze: 0 };
      if (result.medal === 'gold') stats.gold++;
      if (result.medal === 'silver') stats.silver++;
      if (result.medal === 'bronze') stats.bronze++;
      clubMedalMap.set(clubId, stats);
    }

    let clubDeliveries: ClubMedalDeliveryInput[] = [];
    let clubDeliveryResult: Awaited<ReturnType<typeof dispatchClubMedalDeliveries>> | null = null;
    if (clubMedalMap.size > 0) {
      const { data: clubProfiles, error: clubProfilesError } = await supabase
        .from('user_profiles')
        .select('id, club_id, email, full_name')
        .eq('role', 'club')
        .eq('is_active', true)
        .in('club_id', [...clubMedalMap.keys()]);
      if (clubProfilesError) {
        return NextResponse.json(
          { success: false, error: `Unable to find accounts for medalist clubs: ${clubProfilesError.message}` },
          { status: 500 }
        );
      }

      clubAccountsNotified = clubProfiles?.length ?? 0;
      for (const profile of clubProfiles ?? []) notifiedIds.add(profile.club_id);
      clubsNotified = notifiedIds.size;
      clubDeliveries = (clubProfiles ?? []).map((profile) => {
        const stats = clubMedalMap.get(profile.club_id) ?? { gold: 0, silver: 0, bronze: 0 };
        const totalMedals = stats.gold + stats.silver + stats.bronze;
        const clubName = clubNameById.get(profile.club_id) ?? 'Votre club';
        const message = `${clubName} a remporté ${totalMedals} médaille(s). Bilan : 🥇 ${stats.gold} or, 🥈 ${stats.silver} argent, 🥉 ${stats.bronze} bronze.`;
        const inAppPayload = {
          title: `🏅 Médailles officielles — ${competition.name}`,
          message,
          type: 'competition',
          is_read: false,
          created_at: new Date().toISOString(),
        };
        return {
          recipientUserId: profile.id,
          recipientEmail: profile.email,
          inAppPayload,
          emailPayload: profile.email ? {
            alertType: 'federation_event',
            subject: `[TKD365] 🏅 Médailles officielles — ${competition.name}`,
            title: `🏅 Médailles officielles — ${competition.name}`,
            body: message,
            details: {
              'Compétition': competition.name,
              'Étape': 'Publication des résultats',
              'Club': clubName,
              'Or': String(stats.gold),
              'Argent': String(stats.silver),
              'Bronze': String(stats.bronze),
            },
            recipientEmail: profile.email,
            recipientName: profile.full_name ?? clubName,
            ctaLabel: 'Voir les résultats',
            ctaUrl: getSiteUrl('/official-competition-results'),
          } : null,
        };
      });
    }

    try {
      clubDeliveryResult = await dispatchClubMedalDeliveries(supabase, competition_id, clubDeliveries);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to deliver club medal notifications';
      return NextResponse.json({ success: false, error: message }, { status: 500 });
    }

    if (clubDeliveryResult.inAppFailed) {
      throw new Error("Échec de l’envoi des notifications de médailles aux clubs.");
    }
    clubMedalNotificationAlreadySent = clubDeliveryResult.alreadySent;
    if (clubDeliveries.length > 0 && !clubDeliveryResult.didWork && !clubDeliveryResult.alreadySent) {
      // Rows may already be owned by a concurrent publication request.
      console.info('[auto-publish] Club medal deliveries are already being processed', { competition_id });
    }

    // ── 7. Mark results with at least one recipient ──────────────────────────────
    const resultIds = allResults
      .filter((r) => r.athlete_id || notifiedIds.has(resultClub.get(r.id) ?? ''))
      .map((r) => r.id);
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
      title: `Résultats officiels — ${competition.name}`,
      message: `${athleteNotifRows.length} athlète(s) et ${clubsNotified} club(s) notifié(s)`,
      recipients_count: athleteNotifRows.length,
      notification_type: 'auto_publish',
    });
    if (workflowLogError) {
      return NextResponse.json(
        { success: false, error: `Notifications were sent, but the workflow log could not be saved: ${workflowLogError.message}` },
        { status: 500 }
      );
    }

    if (clubDeliveryResult?.didWork && clubDeliveries.length > 0) {
      const { error: clubNotificationLogError } = await supabase.from('competition_workflow_notifications').insert({
        competition_id,
        step: 'results',
        triggered_by: published_by ?? null,
        triggered_at: new Date().toISOString(),
        title: `Médailles officielles — ${competition.name}`,
        message: `${clubsNotified} club(s) notifié(s)`,
        recipients_count: clubDeliveries.length,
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
      club_medal_summary_in_progress: clubDeliveryResult?.inProgress ?? false,
      club_emails_sent: clubDeliveryResult?.emailsSent ?? 0,
      club_emails_retried: clubDeliveryResult?.emailsRetried ?? 0,
      club_emails_failed: clubDeliveryResult?.emailsFailed ?? 0,
      competition_name: competition.name,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
