// @ts-nocheck -- ported as-is from the original Next.js app (which built with ignoreBuildErrors)
import { configuredReminderOrigin, dispatchClaimedBatch } from '../reminder-automation';
import { NextRequest, NextResponse } from '../../../next-server';
import { createClient } from '../../../supabaseServer';

/**
 * POST /api/email/competition-registration-reminders
 * Scans upcoming competitions whose registration_deadline is in 7 or 3 days,
 * then sends email (via Resend edge function) + in-app notifications to:
 *   - Athletes registered via athlete_competition_entries
 *   - Athletes registered via club_competition_registrants (club dossiers)
 *   - Their clubs (contact_email on dossier)
 *
 * Body: {
 *   dryRun?: boolean;          // If true, returns preview without sending
 *   windowDays?: 7 | 3;       // Which window to check (default: both)
 * }
 */
export async function POST(req: NextRequest) { return runReminder(req, await createClient()); }
export async function runReminder(req: NextRequest, supabase: Awaited<ReturnType<typeof createClient>>, bearer?: string) {
  try {
    const { data: authData, error: authError } = await supabase.auth.getUser(bearer);
    if (authError || !authData?.user) return NextResponse.json({ success: false, error: 'Identité authentifiée requise.' }, { status: 401 });
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)
      || (body.dryRun !== undefined && typeof body.dryRun !== 'boolean')
      || (body.windowDays !== undefined && ![7, 3].includes(body.windowDays))) {
      return NextResponse.json({ success: false, error: 'Fenêtre de notification invalide.' }, { status: 400 });
    }
    const dryRun = body.dryRun === true;
    const windowFilter: number[] = body.windowDays
      ? [Number(body.windowDays)]
      : [7, 3];

    const siteUrl =
      configuredReminderOrigin();
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);

    // Build target date ranges for each window (±1 day tolerance)
    const windows = windowFilter.map((days) => {
      const from = new Date(today);
      from.setUTCDate(from.getUTCDate() + days - 1);
      const to = new Date(today);
      to.setUTCDate(to.getUTCDate() + days + 1);
      return {
        days,
        from: from.toISOString().split('T')[0],
        to: to.toISOString().split('T')[0],
        notifType: `reg_${days}` as const,
      };
    });

    // ── Fetch competitions whose deadline falls in any window ─────────────────
    const orFilter = windows
      .map((w) => `and(registration_deadline.gte.${w.from},registration_deadline.lte.${w.to})`)
      .join(',');

    const { data: competitions, error: compErr } = await supabase
      .from('competitions')
      .select('id, name, comp_type, registration_deadline, date_start, location, city, organizer')
      .eq('published', true)
      .or(orFilter);

    if (compErr) {
      return NextResponse.json({ success: false, error: compErr.message }, { status: 500 });
    }

    if (!competitions || competitions.length === 0) {
      return NextResponse.json({
        success: true,
        sent: 0,
        skipped: 0,
        message: 'Aucune compétition avec une date limite d\'inscription imminente.',
      });
    }

    const results: { competitionId: string; athleteId?: string; type: string; status: string; error?: string }[] = [];
    let sentCount = 0;
    let skippedCount = 0;

    for (const comp of competitions) {
      const { data: authorized, error: authError } = await supabase.rpc('phase374_official_manager', { p_competition: comp.id });
      if (authError) throw new Error('Autorisation compétition non vérifiée.');
      if (authorized !== true) continue;
      if (!comp.registration_deadline) continue;

      const deadlineDate = new Date(String(comp.registration_deadline).slice(0,10));
      deadlineDate.setUTCHours(0, 0, 0, 0);
      const daysUntil = Math.round(
        (deadlineDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24)
      );

      // Find the matching window
      const matchedWindow = windows.find(
        (w) => daysUntil >= w.days - 1 && daysUntil <= w.days + 1
      );
      if (!matchedWindow) continue;

      const { notifType } = matchedWindow;

      const formattedDeadline = deadlineDate.toLocaleDateString('fr-FR', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      });

      // ── Collect athletes registered for this competition ──────────────────
      // Source 1: athlete_competition_entries (direct athlete registrations)
      const { data: directEntries, error: directError } = await supabase
        .from('athlete_competition_entries')
        .select('athlete_id, athletes(id, full_name:name, status, email, user_id, club_id, clubs(id, name, email))')
        .eq('competition_id', comp.id).not('entry_status','in','(rejected,cancelled)');

      // Source 2: club_competition_registrants (via club dossiers)
      const { data: clubRegistrants, error: registrantError } = await supabase
        .from('club_competition_registrants')
        .select(
          'athlete_id, full_name, athletes(id, full_name:name, status, email, user_id, club_id), club_competition_dossiers!inner(contact_email, club_id, clubs(id, name, email))'
        )
        .eq('competition_id', comp.id)
        .eq('reg_status', 'soumis');

      if (directError || registrantError) throw new Error("Inscriptions non vérifiées.");
      // Build a deduplicated map of athlete_id → athlete info
      type AthleteEntry = {
        athleteId: string;
        athleteName: string;
        athleteEmail: string | null;
        userId: string | null;
        clubId: string | null;
        clubName: string | null;
        clubEmail: string | null;
      };

      const athleteMap = new Map<string, AthleteEntry>();

      // Process direct entries
      if (directEntries) {
        for (const entry of directEntries) {
          const ath = (entry as any).athletes;
          if (!ath || ath.status !== 'actif' || !entry.athlete_id) continue;
          const club = ath.clubs;
          athleteMap.set(entry.athlete_id, {
            athleteId: entry.athlete_id,
            athleteName: ath.full_name ?? '',
            athleteEmail: ath.email ?? null,
            userId: ath.user_id ?? null,
            clubId: ath.club_id ?? null,
            clubName: club?.name ?? null,
            clubEmail: club?.email ?? null,
          });
        }
      }

      // Process club registrants
      if (clubRegistrants) {
        for (const reg of clubRegistrants) {
          const ath = (reg as any).athletes;
          const dossier = (reg as any).club_competition_dossiers;
          if (!reg.athlete_id || !ath || ath.status !== 'actif' || ath.club_id !== dossier?.club_id) continue;
          if (!athleteMap.has(reg.athlete_id)) {
            const club = dossier?.clubs;
            athleteMap.set(reg.athlete_id, {
              athleteId: reg.athlete_id,
              athleteName: ath?.full_name ?? reg.full_name ?? '',
              athleteEmail: ath?.email ?? null,
              userId: ath?.user_id ?? null,
              clubId: dossier?.club_id ?? null,
              clubName: club?.name ?? null,
              clubEmail: dossier?.contact_email ?? club?.email ?? null,
            });
          }
        }
      }

      // ── Process each athlete ──────────────────────────────────────────────
      for (const [, athlete] of athleteMap) {
        // Check deduplication
        const { data: existing, error: lookupError } = await supabase
          .from('competition_registration_reminder_logs')
          .select('id')
          .eq('competition_id', comp.id)
          .eq('notification_type', notifType)
          .eq('athlete_id', athlete.athleteId).eq('status','sent')
          .maybeSingle();

        if (lookupError) throw new Error('Journal de rappel non vérifié.');
        if (existing) {
          skippedCount++;
          results.push({
            competitionId: comp.id,
            athleteId: athlete.athleteId,
            type: notifType,
            status: 'skipped',
          });
          continue;
        }

        if (!dryRun) {
          // ── In-app notification ─────────────────────────────────────────
          if (athlete.userId) {
            const { data: notificationId, error: notificationError } = await supabase.rpc('create_competition_registration_inapp_notification', {
              p_athlete_user_id: athlete.userId,
              p_athlete_name: athlete.athleteName,
              p_competition_name: comp.name,
              p_competition_id: comp.id,
              p_days_left: daysUntil,
              p_deadline: String(comp.registration_deadline).slice(0,10),
            });
                if (notificationError || typeof notificationId !== 'string') {
                  return NextResponse.json({ success: false, error: 'Notification interne non confirmée ; vérifier le journal avant réessai.' }, { status: 502 });
                }
          }

          await dispatchClaimedBatch(supabase, {p_kind:'registration', p_athlete:athlete.athleteId, p_subject:comp.id, p_deadline:String(comp.registration_deadline).slice(0,10), p_window:matchedWindow.days}, async () => {
          // ── Send email via Resend edge function ─────────────────────────
          const recipients = [
            ...(athlete.athleteEmail ? [athlete.athleteEmail] : []),
            ...(athlete.clubEmail ? [athlete.clubEmail] : []),
          ].filter(Boolean);

          for (const recipientEmail of new Set(recipients)) {
            const emailPayload = {
              alertType: 'federation_event',
              subject: `[TKD365] ⏰ Rappel inscription — ${comp.name} (J-${daysUntil})`,
              title: `Rappel : clôture des inscriptions dans ${daysUntil} jour(s)`,
              body: `La date limite d'inscription à la compétition « ${comp.name} » est le ${formattedDeadline}. Il vous reste ${daysUntil} jour(s) pour finaliser votre inscription.`,
              details: {
                Compétition: comp.name,
                Discipline: comp.comp_type ?? '—','Date compétition': comp.date_start? new Date(comp.date_start).toLocaleDateString('fr-FR', {
                      day: '2-digit',month: 'long',year: 'numeric',
                    })
                  : '—',
                Lieu: [comp.city, comp.location].filter(Boolean).join(', ') || '—','Clôture inscriptions': formattedDeadline,
                'Jours restants': `${daysUntil} jour(s)`,
                Athlète: athlete.athleteName || '—',Club: athlete.clubName ?? '—',
              },
              recipientEmail,
              ctaLabel: 'Voir les compétitions',
              ctaUrl: `${siteUrl}/athlete-competition-browser`,
            };

            const { error } = await supabase.functions.invoke('send-email-alert', { body: emailPayload });
            if (error) throw new Error('Livraison externe non confirmée.');
          }

          });

          // ── Log the reminder ────────────────────────────────────────────
          const { error: logError } = await supabase.from('competition_registration_reminder_logs').upsert(
            {
              competition_id: comp.id,
              competition_name: comp.name,
              registration_deadline: comp.registration_deadline,
              notification_type: notifType,
              athlete_id: athlete.athleteId,
              athlete_name: athlete.athleteName,
              club_id: athlete.clubId,
              club_name: athlete.clubName,
              sent_to_email: athlete.athleteEmail,
              sent_to_club_email: athlete.clubEmail,
              status: 'sent',
            },
            {
              onConflict: 'competition_id,notification_type,athlete_id',
              ignoreDuplicates: true,
            }
          );

          if (logError) throw new Error('Journal de livraison non confirmé.');
          sentCount++;
          results.push({
            competitionId: comp.id,
            athleteId: athlete.athleteId,
            type: notifType,
            status: 'sent',
          });
        } else {
          results.push({
            competitionId: comp.id,
            athleteId: athlete.athleteId,
            type: notifType,
            status: 'dry_run',
          });
        }
      }
    }

    return NextResponse.json({
      success: true,
      sent: sentCount,
      skipped: skippedCount,
      dryRun,
      competitionsScanned: competitions.length,
      results,
    });
  } catch (err: unknown) {
    return NextResponse.json({ success: false, error: 'Exécution de rappel non confirmée.' }, { status: 502 });
  }
}
