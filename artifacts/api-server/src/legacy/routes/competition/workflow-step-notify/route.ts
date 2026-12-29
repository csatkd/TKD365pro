// @ts-nocheck -- ported as-is from the original Next.js app (which built with ignoreBuildErrors)
'use server';
import { NextRequest, NextResponse } from '../../../next-server';
import { createClient } from '../../../supabaseServer';
import { getSiteUrl } from '../../../requestContext';
import { dispatchClubMedalDeliveries, ensureClubMedalDeliveryJournal } from '../club-medal-deliveries';
import { indexClubsByName, loadClubDirectory, normalizeClubName } from '../club-recipients';

/**
 * POST /api/competition/workflow-step-notify
 * Sends automatic notifications (in-app + email) to athletes and clubs
 * when a workflow step is completed.
 *
 * Body: {
 *   competition_id: string,
 *   competition_name: string,
 *   step: 'enrollment' | 'validation' | 'draws' | 'tatami' | 'scoring' | 'results',
 *   triggered_by?: string,
 * }
 */

type WorkflowStep = 'enrollment' | 'validation' | 'draws' | 'tatami' | 'scoring' | 'results';

interface StepConfig {
  title: string;
  message: (name: string) => string;
  type: string;
  emailSubject: (name: string) => string;
  emailTitle: (name: string) => string;
  emailBody: (name: string) => string;
  ctaLabel: string;
  ctaUrl: string;
  details: (name: string) => Record<string, string>;
}

const STEP_MESSAGES: Record<WorkflowStep, StepConfig> = {
  enrollment: {
    title: '📋 Inscriptions ouvertes',
    message: (name) => `Les inscriptions pour la compétition "${name}" sont maintenant ouvertes. Inscrivez-vous dès maintenant !`,
    type: 'competition',
    emailSubject: (name) => `[TKD365] 📋 Inscriptions ouvertes — ${name}`,
    emailTitle: (name) => `📋 Inscriptions ouvertes — ${name}`,
    emailBody: (name) => `Les inscriptions pour la compétition "${name}" sont maintenant ouvertes sur la plateforme TKD365. Connectez-vous pour inscrire vos athlètes avant la date limite.`,
    ctaLabel: 'Voir les inscriptions',
    ctaUrl: '/competition-enrollment',
    details: (name) => ({
      'Compétition': name,
      'Étape': 'Ouverture des inscriptions',
      'Statut': '✅ Inscriptions ouvertes',
      'Action requise': 'Inscrivez vos athlètes dès maintenant',
    }),
  },
  validation: {
    title: '✅ Paiements validés',
    message: (name) => `Votre paiement d'inscription pour "${name}" a été validé par le staff. Vous êtes officiellement inscrit(e).`,
    type: 'payment',
    emailSubject: (name) => `[TKD365] ✅ Paiement validé — ${name}`,
    emailTitle: (name) => `✅ Paiement validé — ${name}`,
    emailBody: (name) => `Votre paiement d'inscription pour la compétition "${name}" a été validé par le staff fédéral. Vous êtes officiellement inscrit(e) et votre dossier est complet.`,
    ctaLabel: 'Voir mon inscription',
    ctaUrl: '/athlete-competition-hub',
    details: (name) => ({
      'Compétition': name,
      'Étape': 'Validation des paiements',
      'Statut': '✅ Paiement validé',
      'Prochaine étape': 'Tirage au sort des tableaux',
    }),
  },
  draws: {
    title: '🎲 Tirages au sort effectués',
    message: (name) => `Les tirages au sort pour "${name}" ont été générés. Consultez votre tableau de compétition.`,
    type: 'competition',
    emailSubject: (name) => `[TKD365] 🎲 Tirages au sort publiés — ${name}`,
    emailTitle: (name) => `🎲 Tirages au sort — ${name}`,
    emailBody: (name) => `Les tirages au sort pour la compétition "${name}" ont été générés et publiés. Consultez votre tableau de compétition pour connaître vos adversaires et votre position dans le bracket.`,
    ctaLabel: 'Voir les tableaux',
    ctaUrl: '/kyorugi-bracket-public',
    details: (name) => ({
      'Compétition': name,
      'Étape': 'Tirages au sort',
      'Statut': '🎲 Tableaux générés',
      'Action': 'Consultez votre tableau de compétition',
    }),
  },
  tatami: {
    title: '📅 Planning tatamis publié',
    message: (name) => `Le planning des tatamis pour "${name}" est disponible. Vérifiez vos créneaux de passage.`,
    type: 'competition',
    emailSubject: (name) => `[TKD365] 📅 Planning tatamis disponible — ${name}`,
    emailTitle: (name) => `📅 Planning des tatamis — ${name}`,
    emailBody: (name) => `Le planning des tatamis pour la compétition "${name}" est maintenant disponible. Vérifiez vos créneaux de passage et préparez-vous en conséquence.`,
    ctaLabel: 'Voir le planning',
    ctaUrl: '/live-tatami-dashboard',
    details: (name) => ({
      'Compétition': name,
      'Étape': 'Planification des tatamis',
      'Statut': '📅 Planning publié',
      'Action': 'Vérifiez vos créneaux de passage',
    }),
  },
  scoring: {
    title: '⚔️ Scores en cours de saisie',
    message: (name) => `La saisie des scores pour "${name}" est en cours. Les résultats seront disponibles prochainement.`,
    type: 'score',
    emailSubject: (name) => `[TKD365] ⚔️ Compétition en cours — ${name}`,
    emailTitle: (name) => `⚔️ Compétition en cours — ${name}`,
    emailBody: (name) => `La compétition "${name}" est en cours. La saisie des scores est active sur tous les tatamis. Les résultats officiels seront publiés à la fin de la compétition.`,
    ctaLabel: 'Suivre en direct',
    ctaUrl: '/live-leaderboard',
    details: (name) => ({
      'Compétition': name,
      'Étape': 'Saisie des scores',
      'Statut': '⚔️ Compétition en cours',
      'Résultats': 'Disponibles après la compétition',
    }),
  },
  results: {
    title: '🏆 Résultats officiels publiés',
    message: (name) => `Les résultats officiels de "${name}" ont été publiés par la fédération. Consultez votre classement.`,
    type: 'competition',
    emailSubject: (name) => `[TKD365] 🏆 Résultats officiels publiés — ${name}`,
    emailTitle: (name) => `🏆 Résultats officiels — ${name}`,
    emailBody: (name) => `Les résultats officiels de la compétition "${name}" ont été publiés par la fédération. Consultez votre classement et vos points de ranking sur la plateforme TKD365.`,
    ctaLabel: 'Voir les résultats',
    ctaUrl: '/official-competition-results',
    details: (name) => ({
      'Compétition': name,
      'Étape': 'Publication des résultats',
      'Statut': '🏆 Résultats officiels publiés',
      'Action': 'Consultez votre classement et vos points',
    }),
  },
};

const MEDAL_LABELS: Record<string, string> = {
  gold: "Or 🥇",
  silver: "Argent 🥈",
  bronze: "Bronze 🥉",
};

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { competition_id, step } = body as {
      competition_id: string;
      competition_name: string;
      step: WorkflowStep;
      triggered_by?: string;
    };

    if (!competition_id || !step) {
      return NextResponse.json({ success: false, error: 'competition_id and step are required' }, { status: 400 });
    }

    const supabase = await createClient();
    const stepConfig = STEP_MESSAGES[step];

    if (!stepConfig) {
      return NextResponse.json({ success: false, error: `Unknown step: ${step}` }, { status: 400 });
    }

    const { data: actor, error: actorError } = await supabase.auth.getUser();
    const { data: scope, error: scopeError } = await supabase.rpc('phase374_official_manager', { p_competition: competition_id });
    if (actorError || !actor?.user || scopeError || scope !== true) return NextResponse.json({ success: false, error: 'Autorité compétition requise.' }, { status: 403 });
    const { data: competition, error: competitionError } = await supabase.from('competitions').select('name,published').eq('id', competition_id).maybeSingle();
    if (competitionError || !competition?.name) return NextResponse.json({ success: false, error: 'Compétition non vérifiée.' }, { status: 503 });
    const competition_name = competition.name;
    const triggered_by = actor.user.id;

    if (step === 'results') {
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
          { success: false, error: 'Official results notifications require the published workflow phase' },
          { status: 409 }
        );
      }
      try {
        await ensureClubMedalDeliveryJournal(supabase, competition_id);
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Le journal des notifications de médailles est indisponible';
        return NextResponse.json({ success: false, error: message }, { status: 503 });
      }
    }

    // ── Fetch enrolled athletes with emails for this competition ──────────────
    const { data: enrollments, error: enrollmentError } = await supabase.rpc('phase376_workflow_recipients', { p_competition: competition_id });

    if (enrollmentError) return NextResponse.json({ success: false, error: 'Inscriptions non vérifiées.' }, { status: 503 });
    const enrolled = [...new Map((enrollments ?? []).map(e => [e.user_id,e])).values()];

    // ── Fetch athlete profiles to get emails if not in registrations ──────────
    const athleteUserIds = enrolled.map((e) => e.user_id).filter(Boolean);
    let athleteEmailMap: Record<string, string> = {};
    if (athleteUserIds.length > 0) {
      const { data: athleteProfiles, error: athleteProfilesError } = await supabase
        .from('user_profiles')
        .select('id, email, full_name')
        .in('id', athleteUserIds);
      if (athleteProfilesError) {
        return NextResponse.json(
          { success: false, error: `Impossible de charger les coordonnées des athlètes : ${athleteProfilesError.message}` },
          { status: 500 }
        );
      }
      if (athleteProfiles) {
        athleteEmailMap = Object.fromEntries(
          athleteProfiles.map((p) => [p.id, p.email ?? ''])
        );
      }
    }

    // ── Build in-app notifications for athletes ───────────────────────────────
    const notifRows = enrolled.map((e) => ({
      user_id: e.user_id,
      title: stepConfig.title,
      message: stepConfig.message(competition_name),
      type: stepConfig.type,
      is_read: false,
      created_at: new Date().toISOString(),
    }));

    if (notifRows.length > 0) {
      const { error: athleteNotificationError } = await supabase.from('notifications').insert(notifRows);
      if (athleteNotificationError) {
        return NextResponse.json(
          { success: false, error: `Impossible d’enregistrer les notifications des athlètes : ${athleteNotificationError.message}` },
          { status: 500 }
        );
      }
    }

    // ── Send emails to athletes ───────────────────────────────────────────────
    let emailsSentCount = 0;
    let emailsFailedCount = 0;
    const emailPromises: Promise<void>[] = [];

    for (const e of enrolled) {
      const recipientEmail = e.athlete_email ?? athleteEmailMap[e.user_id] ?? '';
      if (!recipientEmail) continue;

      emailPromises.push(
        supabase.functions
          .invoke('send-email-alert', {
            body: {
              alertType: 'federation_event',
              subject: stepConfig.emailSubject(competition_name),
              title: stepConfig.emailTitle(competition_name),
              body: stepConfig.emailBody(competition_name),
              details: stepConfig.details(competition_name),
              recipientEmail,
              recipientName: e.full_name ?? 'Athlète',
              ctaLabel: stepConfig.ctaLabel,
              ctaUrl: getSiteUrl(stepConfig.ctaUrl),
            },
          })
          .then(({ error }) => { if (error) throw error; emailsSentCount++; })
          .catch((err: unknown) => {
            emailsFailedCount++;
            console.warn('[workflow-step-notify] Email send failed:', err);
          })
      );
    }

    // ── Notify club managers (in-app + email) ─────────────────────────────────
    let clubManagers: Array<{
      id: string;
      club_id: string | null;
      email: string | null;
      full_name: string | null;
    }> = [];
    const medalSummaryByClub = new Map<string, {
      clubName: string;
      gold: number;
      silver: number;
      bronze: number;
      medalists: Array<{ athleteName: string; categoryName: string; medal: string }>;
    }>();
    const managerClubNameById = new Map<string, string>();
    let clubMedalNotificationAlreadySent = false;
    let clubDeliveryResult: Awaited<ReturnType<typeof dispatchClubMedalDeliveries>> | null = null;

    if (step === 'results') {
      const { data: medalResults, error: medalResultsError } = await supabase
          .from('competition_final_results')
          .select('athlete_id, athlete_name, athlete_club, category_name, medal')
          .eq('competition_id', competition_id)
          .eq('publish_status', 'published')
          .not('medal', 'is', null);

        if (medalResultsError) {
          return NextResponse.json(
            { success: false, error: `Impossible de charger les médailles publiées : ${medalResultsError.message}` },
            { status: 500 }
          );
        }

        const results = medalResults ?? [];
        const athleteIds = [...new Set(results.map((result) => result.athlete_id).filter(Boolean))];
        const { data: athleteProfiles, error: athleteProfilesError } = athleteIds.length
          ? await supabase.from('user_profiles').select('id, club_id').in('id', athleteIds)
          : { data: [], error: null };

        if (athleteProfilesError) {
          return NextResponse.json(
            { success: false, error: `Impossible de rattacher les médaillés à leurs clubs : ${athleteProfilesError.message}` },
            { status: 500 }
          );
        }

        const athleteClubIds = new Map(
          (athleteProfiles ?? []).map((profile) => [profile.id, profile.club_id])
        );
        const { data: clubs, error: clubsError } = results.length
          ? await loadClubDirectory(supabase)
          : { data: [], error: null };

        if (clubsError) {
          return NextResponse.json(
            { success: false, error: `Impossible de retrouver les clubs des médaillés : ${clubsError.message}` },
            { status: 500 }
          );
        }

        const clubIdByName = indexClubsByName(clubs);
        const clubNameById = new Map(
          (clubs ?? []).map((club) => [club.id, club.name])
        );
        for (const [clubId, clubName] of clubNameById) managerClubNameById.set(clubId, clubName);

        for (const result of results) {
          const medal = result.medal;
          if (!MEDAL_LABELS[medal]) continue;

          const clubId =
            (result.athlete_id ? athleteClubIds.get(result.athlete_id) : null) ??
            clubIdByName.get(normalizeClubName(result.athlete_club));
          if (!clubId) continue;

          const summary = medalSummaryByClub.get(clubId) ?? {
            clubName: clubNameById.get(clubId) ?? result.athlete_club?.trim() ?? 'Votre club',
            gold: 0,
            silver: 0,
            bronze: 0,
            medalists: [],
          };
          if (medal === 'gold') summary.gold++;
          if (medal === 'silver') summary.silver++;
          if (medal === 'bronze') summary.bronze++;
          summary.medalists.push({
            athleteName: result.athlete_name ?? 'Athlète',
            categoryName: result.category_name ?? 'Catégorie',
            medal,
          });
          medalSummaryByClub.set(clubId, summary);
        }

        const clubIds = [...medalSummaryByClub.keys()];
        if (clubIds.length > 0) {
          const { data: managers, error: managersError } = await supabase
            .from('user_profiles')
            .select('id, club_id, email, full_name')
            .eq('role', 'club')
            .eq('is_active', true)
            .in('club_id', clubIds);

          if (managersError) {
            return NextResponse.json(
              { success: false, error: `Impossible de retrouver les responsables des clubs médaillés : ${managersError.message}` },
              { status: 500 }
            );
          }
          clubManagers = managers ?? [];
      }
    } else {
      const { data: registeredClubs, error: registeredClubError } = await supabase.from('club_competition_registrants').select('club_id').eq('competition_id', competition_id).eq('reg_status', 'soumis');
      if (registeredClubError) return NextResponse.json({ success: false, error: 'Clubs inscrits non vérifiés.' }, { status: 503 });
      const scopedClubIds = [...new Set([...(registeredClubs ?? []).map(r => r.club_id), ...enrolled.map(r => r.club_id)].filter(Boolean))];
      const { data: federal, error: federalError } = await supabase.rpc('phase375_federal_actor');
      if (federalError) return NextResponse.json({ success: false, error: 'Autorité fédérale non vérifiée.' }, { status: 503 });
      const query = supabase.from('user_profiles').select('id, club_id, email, full_name').eq('role', 'club').eq('is_active', true);
      const broadcast = step === 'enrollment' && competition.published === true && federal === true;
      const { data: managers, error: managersError } = broadcast ? await query : scopedClubIds.length ? await query.in('club_id', scopedClubIds) : { data: [], error: null };

      if (managersError) {
        return NextResponse.json(
          { success: false, error: `Impossible de retrouver les responsables des clubs : ${managersError.message}` },
          { status: 500 }
        );
      }
      clubManagers = managers ?? [];
      const managerClubIds = [...new Set(clubManagers.map((manager) => manager.club_id).filter(Boolean))];
      if (managerClubIds.length > 0) {
        const { data: managerClubs, error: managerClubsError } = await supabase
          .from('clubs')
          .select('id, name')
          .in('id', managerClubIds);
        if (managerClubsError) {
          return NextResponse.json(
            { success: false, error: `Impossible de retrouver les noms des clubs : ${managerClubsError.message}` },
            { status: 500 }
          );
        }
        for (const club of managerClubs ?? []) {
          if (club.name) managerClubNameById.set(club.id, club.name);
        }
      }
    }

    if (step === 'results') {
      const clubDeliveries = clubManagers.map((manager) => {
        const summary = manager.club_id ? medalSummaryByClub.get(manager.club_id) : undefined;
        const clubName = summary?.clubName ??
          (manager.club_id ? managerClubNameById.get(manager.club_id) : undefined) ??
          'Votre club';
        const medalCount = summary ? summary.gold + summary.silver + summary.bronze : 0;
        const medalistList = summary?.medalists
          .slice(0, 8)
          .map((medalist) => `${medalist.athleteName} — ${MEDAL_LABELS[medalist.medal]} (${medalist.categoryName})`)
          .join('; ');
        const message = summary
          ? `${summary.clubName} a remporté ${medalCount} médaille(s) lors de "${competition_name}". Bilan : 🥇 ${summary.gold} or, 🥈 ${summary.silver} argent, 🥉 ${summary.bronze} bronze.${medalistList ? ` Médaillés : ${medalistList}.` : ''}`
          : `[${clubName}] ${stepConfig.message(competition_name)}`;
        const emailBody = summary
          ? `${summary.clubName} a remporté ${medalCount} médaille(s) lors de "${competition_name}". Bilan : Or ${summary.gold}, Argent ${summary.silver}, Bronze ${summary.bronze}.${medalistList ? ` Médaillés : ${medalistList}.` : ''}`
          : `[${clubName}] ${stepConfig.emailBody(competition_name)}`;
        const details = {
          ...stepConfig.details(competition_name),
          'Club': clubName,
          ...(summary ? {
            'Or': String(summary.gold),
            'Argent': String(summary.silver),
            'Bronze': String(summary.bronze),
            ...(medalistList ? { 'Médaillés': medalistList } : {}),
          } : {}),
        };

        return {
          recipientUserId: manager.id,
          recipientEmail: manager.email,
          inAppPayload: {
            title: `🏅 Médailles officielles — ${competition_name}`,
            message,
            type: stepConfig.type,
            is_read: false,
            created_at: new Date().toISOString(),
          },
          emailPayload: manager.email ? {
            alertType: 'federation_event',
            subject: `[TKD365] 🏅 Médailles officielles — ${competition_name}`,
            title: `🏅 Médailles officielles — ${competition_name}`,
            body: emailBody,
            details,
            recipientEmail: manager.email,
            recipientName: manager.full_name ?? clubName,
            ctaLabel: stepConfig.ctaLabel,
            ctaUrl: getSiteUrl(stepConfig.ctaUrl),
          } : null,
        };
      });

      try {
        clubDeliveryResult = await dispatchClubMedalDeliveries(supabase, competition_id, clubDeliveries);
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Impossible de livrer les notifications des clubs';
        return NextResponse.json({ success: false, error: message }, { status: 500 });
      }
      clubMedalNotificationAlreadySent = clubDeliveryResult.alreadySent;
      emailsSentCount += clubDeliveryResult.emailsSent;
      emailsFailedCount += clubDeliveryResult.emailsFailed;
    }

    if (step !== 'results' && clubManagers.length > 0) {
      const clubNotifRows = clubManagers.map((manager) => {
        const summary = manager.club_id ? medalSummaryByClub.get(manager.club_id) : undefined;
        const clubName = summary?.clubName ??
          (manager.club_id ? managerClubNameById.get(manager.club_id) : undefined) ??
          'Votre club';
        const medalCount = summary ? summary.gold + summary.silver + summary.bronze : 0;
        const medalistList = summary?.medalists
          .slice(0, 8)
          .map((medalist) => `${medalist.athleteName} — ${MEDAL_LABELS[medalist.medal]} (${medalist.categoryName})`)
          .join('; ');
        const resultsMessage = summary
          ? `${summary.clubName} a remporté ${medalCount} médaille(s) lors de "${competition_name}". Bilan : 🥇 ${summary.gold} or, 🥈 ${summary.silver} argent, 🥉 ${summary.bronze} bronze.${medalistList ? ` Médaillés : ${medalistList}.` : ''}`
          : `[${clubName}] ${stepConfig.message(competition_name)}`;

        return {
          user_id: manager.id,
          title: step === 'results' ? `🏅 Médailles officielles — ${competition_name}` : stepConfig.title,
          message: resultsMessage,
          type: stepConfig.type,
          is_read: false,
          created_at: new Date().toISOString(),
        };
      });
      const { error: clubNotificationError } = await supabase.from('notifications').insert(clubNotifRows);
      if (clubNotificationError) {
        return NextResponse.json(
          { success: false, error: `Impossible d’enregistrer les notifications des clubs : ${clubNotificationError.message}` },
          { status: 500 }
        );
      }

      for (const manager of clubManagers) {
        if (!manager.email) continue;
        const summary = manager.club_id ? medalSummaryByClub.get(manager.club_id) : undefined;
        const clubName = summary?.clubName ??
          (manager.club_id ? managerClubNameById.get(manager.club_id) : undefined) ??
          'Votre club';
        const medalCount = summary ? summary.gold + summary.silver + summary.bronze : 0;
        const medalistList = summary?.medalists
          .slice(0, 8)
          .map((medalist) => `${medalist.athleteName} — ${MEDAL_LABELS[medalist.medal]} (${medalist.categoryName})`)
          .join('; ');
        const emailBody = summary
          ? `${summary.clubName} a remporté ${medalCount} médaille(s) lors de "${competition_name}". Bilan : Or ${summary.gold}, Argent ${summary.silver}, Bronze ${summary.bronze}.${medalistList ? ` Médaillés : ${medalistList}.` : ''}`
          : `[${clubName}] ${stepConfig.emailBody(competition_name)}`;

        emailPromises.push(
          supabase.functions
            .invoke('send-email-alert', {
              body: {
                alertType: 'federation_event',
                subject: step === 'results'
                  ? `[TKD365] 🏅 Médailles officielles — ${competition_name}`
                  : stepConfig.emailSubject(competition_name),
                title: step === 'results'
                  ? `🏅 Médailles officielles — ${competition_name}`
                  : stepConfig.emailTitle(competition_name),
                body: emailBody,
                details: {
                  ...stepConfig.details(competition_name),
                  'Club': clubName,
                  ...(summary ? {
                    'Or': String(summary.gold),
                    'Argent': String(summary.silver),
                    'Bronze': String(summary.bronze),
                    ...(medalistList ? { 'Médaillés': medalistList } : {}),
                  } : {}),
                },
                recipientEmail: manager.email,
                recipientName: manager.full_name ?? clubName,
                ctaLabel: stepConfig.ctaLabel,
                ctaUrl: getSiteUrl(stepConfig.ctaUrl),
              },
            })
            .then(({ error }) => {
              if (error) throw error;
              emailsSentCount++;
            })
            .catch((err: unknown) => {
              emailsFailedCount++;
              console.warn('[workflow-step-notify] Club email send failed:', err);
            })
        );
      }
    }

    // Wait for all emails (non-blocking — errors are swallowed above)
    await Promise.allSettled(emailPromises);

    // ── Log workflow step notification ────────────────────────────────────────
    const shouldLogStepNotification = step !== 'results' || Boolean(clubDeliveryResult?.didWork);
    if (shouldLogStepNotification) {
      const { error: notificationLogError } = await supabase.from('competition_workflow_notifications').insert({
        competition_id,
        step,
        title: stepConfig.title,
        message: stepConfig.message(competition_name),
        triggered_by: triggered_by ?? null,
        triggered_at: new Date().toISOString(),
        sent_by: triggered_by ?? null,
        sent_at: new Date().toISOString(),
        recipients_count: notifRows.length + clubManagers.length,
        notification_type: step === 'results' ? 'club_medal_summary' : 'step_transition',
        emails_sent: emailsSentCount,
      });
      if (notificationLogError) {
        return NextResponse.json(
          { success: false, error: `Les notifications ont été envoyées, mais leur journal n’a pas été enregistré : ${notificationLogError.message}` },
          { status: 500 }
        );
      }
    }

    // ── Update workflow state ─────────────────────────────────────────────────
    await supabase
      .from('competition_workflow_states')
      .upsert(
        {
          competition_id,
          current_step: step,
          [`${step}_completed_at`]: new Date().toISOString(),
          [`${step}_completed_by`]: triggered_by ?? null,
          notifications_sent_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'competition_id' }
      );

    return NextResponse.json({
      success: true,
      step,
      athletes_notified: notifRows.length,
      clubs_notified: step === 'results'
        ? new Set(clubManagers.map((manager) => manager.club_id).filter(Boolean)).size
        : clubManagers.length,
      club_accounts_notified: clubManagers.length,
      club_medal_summary_already_sent: clubMedalNotificationAlreadySent,
      club_medal_summary_in_progress: clubDeliveryResult?.inProgress ?? false,
      club_emails_retried: clubDeliveryResult?.emailsRetried ?? 0,
      club_emails_failed: clubDeliveryResult?.emailsFailed ?? 0,
      emails_sent: emailsSentCount,
      emails_failed: emailsFailedCount,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
