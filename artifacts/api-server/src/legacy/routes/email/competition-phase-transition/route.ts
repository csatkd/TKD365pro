// @ts-nocheck -- ported as-is from the original Next.js app (which built with ignoreBuildErrors)
import { getSiteUrl } from '../../../requestContext';
import { NextRequest, NextResponse } from '../../../next-server';
import { createClient } from '../../../supabaseServer';

/**
 * POST /api/email/competition-phase-transition
 *
 * Sends automated emails to clubs and staff when a competition transitions
 * between phases:
 *   draft → open       : Ouverture des inscriptions
 *   open  → closed     : Clôture des inscriptions
 *   closed → draws     : Tirages publiés
 *   draws → tatami     : (internal, no email)
 *   tatami → scoring   : Notation ouverte (compétition en cours)
 *   scoring → results  : (internal validation)
 *   results → published: Résultats publiés
 *
 * Body: {
 *   competition_id: string,
 *   from_phase: string,
 *   to_phase: string,
 *   competition_name?: string,   // optional override
 *   notes?: string,
 * }
 */

type PhaseKey = 'draft' | 'open' | 'closed' | 'draws' | 'tatami' | 'scoring' | 'results' | 'published';

// Also support workflow step names used by the older workflow-transition route
type StepKey = 'enrollment' | 'validation' | 'draws' | 'tatami' | 'scoring' | 'results';

// Normalise step/phase names to canonical phase names
function normalisePhase(raw: string): PhaseKey | null {
  const map: Record<string, PhaseKey> = {
    draft:      'draft',
    open:       'open',
    enrollment: 'open',
    closed:     'closed',
    validation: 'closed',
    draws:      'draws',
    tatami:     'tatami',
    scoring:    'scoring',
    results:    'results',
    published:  'published',
  };
  return map[raw] ?? null;
}

interface PhaseEmailConfig {
  subject: string;
  title: string;
  body: string;
  alertType: string;
  /** Which DB roles receive this email */
  targetRoles: string[];
  emoji: string;
  ctaLabel: string;
  ctaPath: string;
}

const PHASE_EMAIL_CONFIG: Partial<Record<PhaseKey, PhaseEmailConfig>> = {
  open: {
    alertType: 'federation_event',
    emoji: '🟢',
    subject: '[TKD365] 🟢 Inscriptions ouvertes — {competition}',
    title: '🟢 Inscriptions ouvertes — {competition}',
    body: 'Les inscriptions pour la compétition "{competition}" sont désormais ouvertes. Connectez-vous à la plateforme TKD365 pour inscrire vos athlètes avant la date limite.',
    targetRoles: ['club', 'coach', 'federation', 'ligue', 'staff', 'admin'],
    ctaLabel: 'Inscrire mes athlètes',
    ctaPath: '/athlete-competition-browser',
  },
  closed: {
    alertType: 'schedule_change',
    emoji: '🔴',
    subject: '[TKD365] 🔴 Inscriptions clôturées — {competition}',
    title: '🔴 Clôture des inscriptions — {competition}',
    body: 'Les inscriptions pour la compétition "{competition}" sont maintenant clôturées. La phase de validation des dossiers et des paiements est en cours.',
    targetRoles: ['club', 'coach', 'federation', 'ligue', 'staff', 'admin'],
    ctaLabel: 'Voir les inscriptions',
    ctaPath: '/staff-registration-review',
  },
  draws: {
    alertType: 'bracket_published',
    emoji: '🎯',
    subject: '[TKD365] 🎯 Tirages au sort publiés — {competition}',
    title: '🎯 Tirages au sort publiés — {competition}',
    body: 'Les tableaux de compétition pour "{competition}" ont été générés et publiés. Consultez les tirages pour connaître les adversaires et la composition des poules.',
    targetRoles: ['club', 'coach', 'federation', 'ligue', 'staff', 'admin', 'arbitre'],
    ctaLabel: 'Voir les tirages',
    ctaPath: '/tirages-au-sort',
  },
  scoring: {
    alertType: 'schedule_change',
    emoji: '⚔️',
    subject: '[TKD365] ⚔️ Compétition en cours — Notation ouverte — {competition}',
    title: '⚔️ Notation ouverte — {competition}',
    body: 'La compétition "{competition}" est maintenant en cours. La saisie des scores est ouverte sur tous les tatamis. Suivez les résultats en direct sur la plateforme.',
    targetRoles: ['club', 'coach', 'federation', 'ligue', 'staff', 'admin', 'arbitre'],
    ctaLabel: 'Suivre en direct',
    ctaPath: '/live-competition-results',
  },
  published: {
    alertType: 'athlete_certified',
    emoji: '🏆',
    subject: '[TKD365] 🏆 Résultats officiels publiés — {competition}',
    title: '🏆 Résultats officiels — {competition}',
    body: 'Les résultats officiels de la compétition "{competition}" ont été publiés par la fédération. Consultez le palmarès complet et les classements mis à jour.',
    targetRoles: ['club', 'coach', 'federation', 'ligue', 'staff', 'admin', 'athlete'],
    ctaLabel: 'Voir les résultats',
    ctaPath: '/official-competition-results',
  },
};

function interpolate(template: string, competition: string): string {
  return template.replace(/\{competition\}/g, competition);
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      competition_id,
      from_phase: fromRaw,
      to_phase: toRaw,
      competition_name: nameOverride,
      notes,
    } = body as {
      competition_id: string;
      from_phase: string;
      to_phase: string;
      competition_name?: string;
      notes?: string;
    };

    if (!competition_id || !toRaw) {
      return NextResponse.json(
        { success: false, error: 'competition_id and to_phase are required' },
        { status: 400 }
      );
    }

    const toPhase = normalisePhase(toRaw);
    if (!toPhase) {
      return NextResponse.json(
        { success: false, error: `Unknown phase: ${toRaw}` },
        { status: 400 }
      );
    }

    const emailConfig = PHASE_EMAIL_CONFIG[toPhase];
    if (!emailConfig) {
      // No email configured for this phase transition (e.g. tatami, results)
      return NextResponse.json({
        success: true,
        skipped: true,
        reason: `No email configured for phase transition to "${toPhase}"`,
      });
    }

    const supabase = await createClient();

    // ── Fetch competition details ─────────────────────────────────────────────
    const { data: competition, error: compErr } = await supabase
      .from('competitions')
      .select('name, discipline, start_date, end_date, location, registration_deadline')
      .eq('id', competition_id)
      .maybeSingle();

    if (compErr || !competition) {
      return NextResponse.json(
        { success: false, error: compErr?.message ?? 'Competition not found' },
        { status: 404 }
      );
    }

    const competitionName = nameOverride ?? competition.name ?? 'Compétition';
    const siteUrl = getSiteUrl() ?? 'https://tkdplatfor6426.builtwithrocket.new';

    // ── Build email details block ─────────────────────────────────────────────
    const details: Record<string, string> = {
      'Compétition': competitionName,
      'Phase': interpolate(emailConfig.title, competitionName),
    };
    if (competition.discipline) details['Discipline'] = competition.discipline;
    if (competition.start_date) {
      details['Date de compétition'] = new Date(competition.start_date).toLocaleDateString('fr-FR', {
        day: '2-digit', month: 'long', year: 'numeric',
      });
    }
    if (competition.location) details['Lieu'] = competition.location;
    if (competition.registration_deadline && toPhase === 'open') {
      details['Date limite d\'inscription'] = new Date(competition.registration_deadline).toLocaleDateString('fr-FR', {
        day: '2-digit', month: 'long', year: 'numeric',
      });
    }
    if (notes) details['Note'] = notes;

    // ── Fetch recipients: profiles with target roles ──────────────────────────
    const { data: profiles, error: profilesErr } = await supabase
      .from('profiles')
      .select('id, email, full_name, role')
      .in('role', emailConfig.targetRoles)
      .not('email', 'is', null);

    if (profilesErr) {
      return NextResponse.json(
        { success: false, error: profilesErr.message },
        { status: 500 }
      );
    }

    const recipients = (profiles ?? []) as {
      id: string;
      email: string;
      full_name: string | null;
      role: string;
    }[];

    if (recipients.length === 0) {
      return NextResponse.json({
        success: true,
        sent: 0,
        skipped: true,
        reason: 'No recipients found for target roles',
      });
    }

    // ── Send emails via send-email-alert edge function ────────────────────────
    const sendOne = async (recipient: { email: string; full_name: string | null }) => {
      const emailPayload = {
        alertType: emailConfig.alertType,
        subject: interpolate(emailConfig.subject, competitionName),
        title: interpolate(emailConfig.title, competitionName),
        body: interpolate(emailConfig.body, competitionName),
        details,
        recipientEmail: recipient.email,
        recipientName: recipient.full_name ?? recipient.email,
        ctaLabel: emailConfig.ctaLabel,
        ctaUrl: `${siteUrl}${emailConfig.ctaPath}`,
      };

      return supabase.functions.invoke('send-email-alert', { body: emailPayload });
    };

    // Send in batches of 10 to avoid overwhelming the edge function
    const BATCH_SIZE = 10;
    let sent = 0;
    let failed = 0;
    const errors: string[] = [];

    for (let i = 0; i < recipients.length; i += BATCH_SIZE) {
      const batch = recipients.slice(i, i + BATCH_SIZE);
      const results = await Promise.allSettled(batch.map(sendOne));
      results.forEach((r, idx) => {
        if (r.status === 'fulfilled' && !r.value.error) {
          sent++;
        } else {
          failed++;
          const errMsg = r.status === 'rejected' ? r.reason?.message ??'Unknown error' : r.value.error?.message ??'Send error';
          errors.push(`${batch[idx].email}: ${errMsg}`);
        }
      });
    }

    // ── Log the email dispatch in workflow audit ──────────────────────────────
    await supabase.from('competition_workflow_audit_log').insert({
      competition_id,
      from_step: normalisePhase(fromRaw ?? '') ?? fromRaw ?? 'unknown',
      to_step: toPhase,
      transitioned_by: null,
      transitioned_at: new Date().toISOString(),
      notes: `[EMAIL DISPATCH] Phase transition emails sent: ${sent} success, ${failed} failed`,
      metadata: {
        email_dispatch: true,
        phase: toPhase,
        recipients_count: recipients.length,
        sent,
        failed,
        errors: errors.slice(0, 5), // cap stored errors
      },
    }).then(() => {}).catch(() => {}); // non-blocking

    return NextResponse.json({
      success: true,
      phase: toPhase,
      competition_name: competitionName,
      recipients_count: recipients.length,
      sent,
      failed,
      ...(errors.length > 0 ? { errors: errors.slice(0, 5) } : {}),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Internal server error';
    console.error('[competition-phase-transition email] Error:', message);
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
