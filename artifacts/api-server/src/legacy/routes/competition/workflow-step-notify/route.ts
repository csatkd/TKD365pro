// @ts-nocheck -- ported as-is from the original Next.js app (which built with ignoreBuildErrors)
'use server';
import { NextRequest, NextResponse } from '../../../next-server';
import { createClient } from '../../../supabaseServer';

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
    type: 'info',
    emailSubject: (name) => `[TKD365] 📋 Inscriptions ouvertes — ${name}`,
    emailTitle: (name) => `📋 Inscriptions ouvertes — ${name}`,
    emailBody: (name) => `Les inscriptions pour la compétition "${name}" sont maintenant ouvertes sur la plateforme TKD365. Connectez-vous pour inscrire vos athlètes avant la date limite.`,
    ctaLabel: 'Voir les inscriptions',
    ctaUrl: 'https://tkd365.pro/competition-enrollment',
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
    type: 'success',
    emailSubject: (name) => `[TKD365] ✅ Paiement validé — ${name}`,
    emailTitle: (name) => `✅ Paiement validé — ${name}`,
    emailBody: (name) => `Votre paiement d'inscription pour la compétition "${name}" a été validé par le staff fédéral. Vous êtes officiellement inscrit(e) et votre dossier est complet.`,
    ctaLabel: 'Voir mon inscription',
    ctaUrl: 'https://tkd365.pro/athlete-competition-hub',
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
    type: 'info',
    emailSubject: (name) => `[TKD365] 🎲 Tirages au sort publiés — ${name}`,
    emailTitle: (name) => `🎲 Tirages au sort — ${name}`,
    emailBody: (name) => `Les tirages au sort pour la compétition "${name}" ont été générés et publiés. Consultez votre tableau de compétition pour connaître vos adversaires et votre position dans le bracket.`,
    ctaLabel: 'Voir les tableaux',
    ctaUrl: 'https://tkd365.pro/kyorugi-bracket-public',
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
    type: 'info',
    emailSubject: (name) => `[TKD365] 📅 Planning tatamis disponible — ${name}`,
    emailTitle: (name) => `📅 Planning des tatamis — ${name}`,
    emailBody: (name) => `Le planning des tatamis pour la compétition "${name}" est maintenant disponible. Vérifiez vos créneaux de passage et préparez-vous en conséquence.`,
    ctaLabel: 'Voir le planning',
    ctaUrl: 'https://tkd365.pro/live-tatami-dashboard',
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
    type: 'info',
    emailSubject: (name) => `[TKD365] ⚔️ Compétition en cours — ${name}`,
    emailTitle: (name) => `⚔️ Compétition en cours — ${name}`,
    emailBody: (name) => `La compétition "${name}" est en cours. La saisie des scores est active sur tous les tatamis. Les résultats officiels seront publiés à la fin de la compétition.`,
    ctaLabel: 'Suivre en direct',
    ctaUrl: 'https://tkd365.pro/live-leaderboard',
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
    type: 'achievement',
    emailSubject: (name) => `[TKD365] 🏆 Résultats officiels publiés — ${name}`,
    emailTitle: (name) => `🏆 Résultats officiels — ${name}`,
    emailBody: (name) => `Les résultats officiels de la compétition "${name}" ont été publiés par la fédération. Consultez votre classement et vos points de ranking sur la plateforme TKD365.`,
    ctaLabel: 'Voir les résultats',
    ctaUrl: 'https://tkd365.pro/official-competition-results',
    details: (name) => ({
      'Compétition': name,
      'Étape': 'Publication des résultats',
      'Statut': '🏆 Résultats officiels publiés',
      'Action': 'Consultez votre classement et vos points',
    }),
  },
};

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { competition_id, competition_name, step, triggered_by } = body as {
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
    }

    // ── Fetch enrolled athletes with emails for this competition ──────────────
    const { data: enrollments } = await supabase
      .from('event_registrations')
      .select('user_id, athlete_name, athlete_email')
      .eq('competition_id', competition_id)
      .not('user_id', 'is', null);

    const enrolled = enrollments ?? [];

    // ── Fetch athlete profiles to get emails if not in registrations ──────────
    const athleteUserIds = enrolled.map((e) => e.user_id).filter(Boolean);
    let athleteEmailMap: Record<string, string> = {};
    if (athleteUserIds.length > 0) {
      const { data: athleteProfiles } = await supabase
        .from('profiles')
        .select('id, email, full_name')
        .in('id', athleteUserIds);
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
      await supabase.from('notifications').insert(notifRows);
    }

    // ── Send emails to athletes ───────────────────────────────────────────────
    let emailsSentCount = 0;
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
              recipientName: e.athlete_name ?? 'Athlète',
              ctaLabel: stepConfig.ctaLabel,
              ctaUrl: stepConfig.ctaUrl,
            },
          })
          .then(() => { emailsSentCount++; })
          .catch((err: unknown) => {
            console.warn('[workflow-step-notify] Email send failed:', err);
          })
      );
    }

    // ── Notify club managers (in-app + email) ─────────────────────────────────
    const { data: clubManagers } = await supabase
      .from('profiles')
      .select('id, club_name, email, full_name')
      .eq('role', 'club');

    if (clubManagers && clubManagers.length > 0) {
      const clubNotifRows = clubManagers.map((cm) => ({
        user_id: cm.id,
        title: stepConfig.title,
        message: `[${cm.club_name ?? 'Votre club'}] ${stepConfig.message(competition_name)}`,
        type: stepConfig.type,
        is_read: false,
        created_at: new Date().toISOString(),
      }));
      await supabase.from('notifications').insert(clubNotifRows);

      // Send emails to club managers
      for (const cm of clubManagers) {
        if (!cm.email) continue;
        emailPromises.push(
          supabase.functions
            .invoke('send-email-alert', {
              body: {
                alertType: 'federation_event',
                subject: stepConfig.emailSubject(competition_name),
                title: stepConfig.emailTitle(competition_name),
                body: `[${cm.club_name ?? 'Votre club'}] ${stepConfig.emailBody(competition_name)}`,
                details: {
                  ...stepConfig.details(competition_name),
                  'Club': cm.club_name ?? 'Votre club',
                },
                recipientEmail: cm.email,
                recipientName: cm.full_name ?? cm.club_name ?? 'Responsable de club',
                ctaLabel: stepConfig.ctaLabel,
                ctaUrl: stepConfig.ctaUrl,
              },
            })
            .then(() => { emailsSentCount++; })
            .catch((err: unknown) => {
              console.warn('[workflow-step-notify] Club email send failed:', err);
            })
        );
      }
    }

    // Wait for all emails (non-blocking — errors are swallowed above)
    await Promise.allSettled(emailPromises);

    // ── Log workflow step notification ────────────────────────────────────────
    await supabase.from('competition_workflow_notifications').insert({
      competition_id,
      step,
      title: stepConfig.title,
      message: stepConfig.message(competition_name),
      triggered_by: triggered_by ?? null,
      triggered_at: new Date().toISOString(),
      sent_by: triggered_by ?? null,
      sent_at: new Date().toISOString(),
      recipients_count: notifRows.length + (clubManagers?.length ?? 0),
      notification_type: 'step_transition',
      emails_sent: emailsSentCount,
    });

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
      clubs_notified: clubManagers?.length ?? 0,
      emails_sent: emailsSentCount,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
