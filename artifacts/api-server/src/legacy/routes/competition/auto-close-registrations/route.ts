// @ts-nocheck -- ported as-is from the original Next.js app (which built with ignoreBuildErrors)
import { getSiteUrl } from '../../../requestContext';
'use server';
import { NextRequest, NextResponse } from '../../../next-server';
import { createClient } from '../../../supabaseServer';

/**
 * POST /api/competition/auto-close-registrations
 *
 * Clôture automatique des inscriptions à la date limite.
 * Pour chaque compétition en phase "open" dont la registration_deadline est dépassée :
 *   1. Transition de phase : open → closed
 *   2. Envoi des emails de notification aux clubs et staff
 *   3. Journalisation dans competition_auto_advance_log
 *
 * Appelé par le cron pg_cron toutes les heures.
 * Peut aussi être déclenché manuellement avec { competition_id } pour une compétition spécifique.
 *
 * Body (optionnel):
 *   { competition_id?: string, source?: string }
 */

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const { competition_id, source } = body as {
      competition_id?: string;
      source?: string;
    };

    const supabase = await createClient();

    // ── 1. Trouver les compétitions à clôturer ────────────────────────────────
    let query = supabase
      .from('competition_workflow_states')
      .select(`
        id,
        competition_id,
        phase,
        registration_close_notified,
        competitions!inner(
          id,
          name,
          comp_type,
          registration_deadline,
          date_start,
          location
        )
      `)
      .eq('phase', 'open')
      .not('competitions.registration_deadline', 'is', null)
      .lt('competitions.registration_deadline', new Date().toISOString());

    if (competition_id) {
      query = query.eq('competition_id', competition_id);
    }

    const { data: expiredStates, error: fetchError } = await query;

    if (fetchError) {
      console.error('[auto-close-registrations] Fetch error:', fetchError);
      return NextResponse.json(
        { success: false, error: fetchError.message },
        { status: 500 }
      );
    }

    const toClose = (expiredStates ?? []) as Array<{
      id: string;
      competition_id: string;
      phase: string;
      registration_close_notified: boolean;
      competitions: {
        id: string;
        name: string;
        comp_type: string | null;
        registration_deadline: string;
        date_start: string | null;
        location: string | null;
      };
    }>;

    if (toClose.length === 0) {
      return NextResponse.json({
        success: true,
        source: source ?? 'api',
        closed_count: 0,
        message: 'Aucune compétition à clôturer',
      });
    }

    const results: Array<{
      competition_id: string;
      competition_name: string;
      closed: boolean;
      email_sent: boolean;
      error?: string;
    }> = [];

    const siteUrl = getSiteUrl() ?? 'https://tkdplatfor6426.builtwithrocket.new';

    // ── 2. Traiter chaque compétition ─────────────────────────────────────────
    for (const state of toClose) {
      const comp = state.competitions;
      const compName = comp.name ?? 'Compétition';

      try {
        // 2a. Transition de phase : open → closed
        const { error: updateError } = await supabase
          .from('competition_workflow_states')
          .update({
            phase: 'closed',
            registration_closed_at: new Date().toISOString(),
            last_transition_at: new Date().toISOString(),
            last_auto_advance_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          })
          .eq('id', state.id)
          .eq('phase', 'open'); // Guard: only update if still open

        if (updateError) {
          console.error(`[auto-close-registrations] Update error for ${state.competition_id}:`, updateError);
          results.push({
            competition_id: state.competition_id,
            competition_name: compName,
            closed: false,
            email_sent: false,
            error: updateError.message,
          });
          continue;
        }

        // 2b. Log dans competition_auto_advance_log
        await supabase
          .from('competition_auto_advance_log')
          .insert({
            competition_id: state.competition_id,
            from_phase: 'open',
            to_phase: 'closed',
            trigger_reason: 'deadline_expired',
            trigger_detail: `Date limite d'inscription atteinte : ${comp.registration_deadline}`,
            advanced_at: new Date().toISOString(),
            success: true,
          });

        // 2c. Marquer la notification comme envoyée (avant l'envoi pour éviter les doublons)
        await supabase
          .from('competition_workflow_states')
          .update({ registration_close_notified: true })
          .eq('id', state.id);

        // 2d. Envoyer les emails de notification via la route dédiée
        let emailSent = false;
        try {
          const emailRes = await fetch(`${siteUrl}/api/email/competition-phase-transition`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              competition_id: state.competition_id,
              from_phase: 'open',
              to_phase: 'closed',
              competition_name: compName,
              notes: `Clôture automatique — date limite atteinte le ${new Date(comp.registration_deadline).toLocaleDateString('fr-FR', {
                day: '2-digit',
                month: 'long',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              })}`,
            }),
          });

          const emailData = await emailRes.json().catch(() => ({}));
          emailSent = emailData?.success === true;
        } catch (emailErr) {
          console.error(`[auto-close-registrations] Email error for ${state.competition_id}:`, emailErr);
        }

        // 2e. Écrire une notification in-app pour le staff
        await supabase
          .from('notifications')
          .insert({
            type: 'schedule_change',
            title: `🔴 Inscriptions clôturées — ${compName}`,
            message: `Les inscriptions pour "${compName}" ont été automatiquement clôturées à la date limite. La phase de validation des dossiers peut commencer.`,
            target_role: 'staff',
            competition_id: state.competition_id,
            is_read: false,
            created_at: new Date().toISOString(),
          })
          .select()
          .maybeSingle();

        results.push({
          competition_id: state.competition_id,
          competition_name: compName,
          closed: true,
          email_sent: emailSent,
        });

      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : 'Unknown error';
        console.error(`[auto-close-registrations] Error processing ${state.competition_id}:`, message);
        results.push({
          competition_id: state.competition_id,
          competition_name: compName,
          closed: false,
          email_sent: false,
          error: message,
        });
      }
    }

    const closedResults = results.filter(r => r.closed);
    const failedResults = results.filter(r => !r.closed);

    return NextResponse.json({
      success: true,
      source: source ?? 'api',
      processed: results.length,
      closed_count: closedResults.length,
      failed_count: failedResults.length,
      results,
    });

  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('[auto-close-registrations] Unexpected error:', message);
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

/**
 * GET /api/competition/auto-close-registrations
 *
 * Retourne les compétitions dont la date limite d'inscription est dépassée
 * mais qui sont encore en phase "open" (non encore clôturées).
 */
export async function GET(req: NextRequest) {
  try {
    const supabase = await createClient();

    const { data: pending, error } = await supabase
      .from('competition_workflow_states')
      .select(`
        competition_id,
        phase,
        registration_close_notified,
        competitions!inner(
          id,
          name,
          registration_deadline,
          comp_type
        )
      `)
      .eq('phase', 'open')
      .not('competitions.registration_deadline', 'is', null)
      .lt('competitions.registration_deadline', new Date().toISOString());

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      pending_close_count: (pending ?? []).length,
      pending: pending ?? [],
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
