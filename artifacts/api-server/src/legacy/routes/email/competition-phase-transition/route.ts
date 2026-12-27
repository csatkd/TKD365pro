// @ts-nocheck -- ported as-is from the original Next.js app (which built with ignoreBuildErrors)
import { getSiteUrl } from '../../../requestContext';
import { NextRequest, NextResponse } from '../../../next-server';
import { createClient } from '../../../supabaseServer';
import { resolvePhaseStaffRecipient } from '../../competition/phase-recipient';

/**
 * POST /api/email/competition-phase-transition
 *
 * Sends the scoped staff email to the verified competition creator only.
 * Participant and club messages remain in workflow-step-notify.
 * Triggered when a competition transitions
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
 *   competition_name?: string,   // ignored: use persisted name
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
    ctaLabel: 'Inscrire mes athlètes',
    ctaPath: '/athlete-competition-browser',
  },
  closed: {
    alertType: 'schedule_change',
    emoji: '🔴',
    subject: '[TKD365] 🔴 Inscriptions clôturées — {competition}',
    title: '🔴 Clôture des inscriptions — {competition}',
    body: 'Les inscriptions pour la compétition "{competition}" sont maintenant clôturées. La phase de validation des dossiers et des paiements est en cours.',
    ctaLabel: 'Voir les inscriptions',
    ctaPath: '/staff-registration-review',
  },
  draws: {
    alertType: 'bracket_published',
    emoji: '🎯',
    subject: '[TKD365] 🎯 Tirages au sort publiés — {competition}',
    title: '🎯 Tirages au sort publiés — {competition}',
    body: 'Les tableaux de compétition pour "{competition}" ont été générés et publiés. Consultez les tirages pour connaître les adversaires et la composition des poules.',
    ctaLabel: 'Voir les tirages',
    ctaPath: '/tirages-au-sort',
  },
  scoring: {
    alertType: 'schedule_change',
    emoji: '⚔️',
    subject: '[TKD365] ⚔️ Compétition en cours — Notation ouverte — {competition}',
    title: '⚔️ Notation ouverte — {competition}',
    body: 'La compétition "{competition}" est maintenant en cours. La saisie des scores est ouverte sur tous les tatamis. Suivez les résultats en direct sur la plateforme.',
    ctaLabel: 'Suivre en direct',
    ctaPath: '/live-competition-results',
  },
  published: {
    alertType: 'athlete_certified',
    emoji: '🏆',
    subject: '[TKD365] 🏆 Résultats officiels publiés — {competition}',
    title: '🏆 Résultats officiels — {competition}',
    body: 'Les résultats officiels de la compétition "{competition}" ont été publiés par la fédération. Consultez le palmarès complet et les classements mis à jour.',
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
      .select('name, comp_type, date_start, location, registration_deadline, created_by')
      .eq('id', competition_id)
      .maybeSingle();

    if (compErr || !competition) {
      return NextResponse.json(
        { success: false, error: 'Competition not found or not accessible' },
        { status: 404 }
      );
    }

    const { data: workflow, error: workflowError } = await supabase
      .from('competition_workflow_states').select('phase').eq('competition_id', competition_id).maybeSingle();
    if (workflowError) return NextResponse.json({ success: false, error: 'Unable to verify competition phase' }, { status: 503 });
    if (workflow?.phase !== toPhase) return NextResponse.json({ success: false, error: 'Requested phase is not the persisted competition phase' }, { status: 409 });
    const competitionName = competition.name ?? 'Compétition';
    const siteUrl = getSiteUrl();

    // ── Build email details block ─────────────────────────────────────────────
    const details: Record<string, string> = {
      'Compétition': competitionName,
      'Phase': interpolate(emailConfig.title, competitionName),
    };
    if (competition.comp_type) details['Discipline'] = competition.comp_type;
    if (competition.date_start && Number.isFinite(Date.parse(competition.date_start))) {
      details['Date de compétition'] = new Date(competition.date_start).toLocaleDateString('fr-FR', {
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

    // Exact persisted creator, no unscoped role broadcast or guessed identity alias.
    const resolution = await resolvePhaseStaffRecipient(supabase, competition.created_by);
    if (resolution.status === 'lookup_failed') {
      return NextResponse.json({ success: false, error: 'Unable to verify notification recipient' }, { status: 503 });
    }
    const recipient = resolution.recipient;
    const recipients = recipient?.email ? [{ ...recipient, email: recipient.email }] : [];
    if (recipients.length === 0) {
      return NextResponse.json({ success: true, sent: 0, skipped: true, reason: 'No verified staff recipient for this competition' });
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
      results.forEach((r) => {
        if (r.status === 'fulfilled' && !r.value.error) {
          sent++;
        } else {
          failed++;
          errors.push('Notification delivery failed');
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
    return NextResponse.json({ success: false, error: 'Unable to dispatch verified phase notification' }, { status: 500 });
  }
}
