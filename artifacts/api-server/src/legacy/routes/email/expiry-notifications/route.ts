// @ts-nocheck -- ported as-is from the original Next.js app (which built with ignoreBuildErrors)
import { configuredReminderOrigin, dispatchClaimedBatch } from '../reminder-automation';
import { NextRequest, NextResponse } from '../../../next-server';
import { createClient } from '../../../supabaseServer';

/**
 * POST /api/email/expiry-notifications
 * Scans athletes for licenses/insurance expiring within 7, 15, or 30 days
 * and sends automated email notifications via Resend (edge function) + in-app notifications.
 *
 * Body: {
 *   dryRun?: boolean;          // If true, returns preview without sending
 *   windowDays?: 7 | 15 | 30; // Which window to check (default: all three)
 * }
 */
export async function POST(req: NextRequest) { return runReminder(req, await createClient()); }
export async function runReminder(req: NextRequest, supabase: Awaited<ReturnType<typeof createClient>>) {
  try {
    const { data: authorized, error: authError } = await supabase.rpc('phase375_federal_actor');
    if (authError || authorized !== true) return NextResponse.json({ success: false, error: 'Autorité fédérale requise.' }, { status: 403 });
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)
      || (body.dryRun !== undefined && typeof body.dryRun !== 'boolean')
      || (body.windowDays !== undefined && ![7, 15, 30].includes(body.windowDays))) {
      return NextResponse.json({ success: false, error: 'Fenêtre de notification invalide.' }, { status: 400 });
    }
    const dryRun = body.dryRun === true;
    const windowFilter: number[] = body.windowDays
      ? [Number(body.windowDays)]
      : [7, 15, 30];

    const siteUrl = configuredReminderOrigin();
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);

    // Build date ranges for each window (±2 day tolerance)
    const windows = windowFilter.map((days) => {
      const from = new Date(today);
      from.setUTCDate(from.getUTCDate() + days - 2);
      const to = new Date(today);
      to.setUTCDate(to.getUTCDate() + days + 2);
      return {
        days,
        from: from.toISOString().split('T')[0],
        to: to.toISOString().split('T')[0],
      };
    });

    // Fetch athletes with expiring licenses or insurance
    const { data: athletes, error: fetchError } = await supabase
      .from('athletes')
      .select('id, full_name:name, email, club_id, license_expiry_date, insurance_expiry_date, license_status, insurance_valid, user_id')
      .eq('status', 'actif')
      .or(
        windows
          .flatMap((w) => [
            `and(license_expiry_date.gte.${w.from},license_expiry_date.lte.${w.to})`,
            `and(insurance_expiry_date.gte.${w.from},insurance_expiry_date.lte.${w.to})`,
          ])
          .join(',')
      );

    if (fetchError) {
      return NextResponse.json({ success: false, error: fetchError.message }, { status: 500 });
    }

    if (!athletes || athletes.length === 0) {
      return NextResponse.json({
        success: true,
        sent: 0,
        skipped: 0,
        message: 'Aucune licence ou assurance en cours d\'expiration trouvée.',
      });
    }

    // Fetch clubs for club email lookup
    const clubIds = [...new Set(athletes.map((a) => a.club_id).filter(Boolean))];
    let clubMap: Record<string, { name: string; email: string }> = {};
    if (clubIds.length > 0) {
      const { data: clubs, error: clubError } = await supabase
        .from('clubs')
        .select('id, name, email')
        .in('id', clubIds);
      if (clubError) throw new Error('Clubs non vérifiés.');
      if (clubs) {
        clubMap = Object.fromEntries(clubs.map((c) => [c.id, { name: c.name, email: c.email }]));
      }
    }

    const results: { athleteId: string; type: string; status: string; error?: string }[] = [];
    let sentCount = 0;
    let skippedCount = 0;

    for (const athlete of athletes) {
      const club = athlete.club_id ? clubMap[athlete.club_id] : null;

      // ── License expiry check ──────────────────────────────────────────────
      for (const w of windows) {
        if (athlete.license_expiry_date) {
          const expiryDate = new Date(athlete.license_expiry_date);
          expiryDate.setUTCHours(0, 0, 0, 0);
          const daysUntil = Math.round((expiryDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
          const notifType = `license_${w.days}` as const;

          if (daysUntil >= w.days - 2 && daysUntil <= w.days + 2) {
            // Check if already sent
            const { data: existing, error: lookupError } = await supabase
              .from('expiry_notification_logs')
              .select('id')
              .eq('athlete_id', athlete.id)
              .eq('notification_type', notifType)
              .eq('expiry_date', athlete.license_expiry_date).eq('status', 'sent')
              .maybeSingle();

            if (lookupError) throw new Error('Journal de rappel non vérifié.');
            if (existing) {
              skippedCount++;
              results.push({ athleteId: athlete.id, type: notifType, status: 'skipped' });
              continue;
            }

            if (!dryRun) {
              const formattedExpiry = expiryDate.toLocaleDateString('fr-FR', {
                day: '2-digit',
                month: 'long',
                year: 'numeric',
              });

              // Send email via Resend edge function
              const recipients = [
                ...(athlete.email ? [athlete.email] : []),
                ...(club?.email ? [club.email] : []),
              ].filter(Boolean);

              // Insert in-app notification for the athlete (if they have a user_id)
              if (athlete.user_id) {
                const { data: notificationId, error: notificationError } = await supabase.rpc('create_license_expiry_inapp_notification', {
                  p_athlete_user_id: athlete.user_id,
                  p_athlete_name: athlete.full_name ?? '',
                  p_expiry_type: 'license',
                  p_days_left: daysUntil,
                  p_expiry_date: athlete.license_expiry_date,
                });
                if (notificationError || typeof notificationId !== 'string') {
                  return NextResponse.json({ success: false, error: 'Notification interne non confirmée ; vérifier le journal avant réessai.' }, { status: 502 });
                }
              }

              await dispatchClaimedBatch(supabase, { p_kind:'license', p_athlete:athlete.id, p_subject:athlete.id, p_deadline:athlete.license_expiry_date, p_window:w.days }, async () => {
              for (const recipientEmail of new Set(recipients)) {
                const emailPayload = {
                  alertType: 'license_expiry_alert',
                  subject: `[TKD365] ⚠️ Licence expirant dans ${daysUntil} jour(s) — ${athlete.full_name}`,
                  title: `Alerte expiration de licence — J-${daysUntil}`,
                  body: `La licence de l'athlète ${athlete.full_name} expire dans ${daysUntil} jour(s) (${formattedExpiry}). Veuillez procéder au renouvellement avant la date d'échéance.`,
                  details: {
                    'Athlète': athlete.full_name ?? '—',
                    'Club': club?.name ?? '—',
                    "Date d'expiration": formattedExpiry,
                    'Jours restants': `${daysUntil} jour(s)`,
                    'Statut licence': athlete.license_status ?? '—',
                  },
                  recipientEmail,
                  ctaLabel: 'Renouveler la licence',
                  ctaUrl: `${siteUrl}/athlete-license-renewal`,
                };
                const { error } = await supabase.functions.invoke('send-email-alert', { body: emailPayload });
                if (error) throw new Error('Livraison externe non confirmée.');
              }

              });

              // Log the notification
              const { error: logError } = await supabase.from('expiry_notification_logs').upsert(
                {
                  athlete_id: athlete.id,
                  notification_type: notifType,
                  expiry_date: athlete.license_expiry_date,
                  sent_to_email: athlete.email,
                  sent_to_club_email: club?.email,
                  athlete_name: athlete.full_name,
                  club_name: club?.name,
                  status: 'sent',
                },
                { onConflict: 'athlete_id,notification_type,expiry_date', ignoreDuplicates: true }
              );

              if (logError) throw new Error('Journal de livraison non confirmé.');
              sentCount++;
              results.push({ athleteId: athlete.id, type: notifType, status: 'sent' });
            } else {
              results.push({ athleteId: athlete.id, type: notifType, status: 'dry_run' });
            }
          }
        }

        // ── Insurance expiry check ──────────────────────────────────────────
        if (athlete.insurance_expiry_date) {
          const expiryDate = new Date(athlete.insurance_expiry_date);
          expiryDate.setUTCHours(0, 0, 0, 0);
          const daysUntil = Math.round((expiryDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
          const notifType = `insurance_${w.days}` as const;

          if (daysUntil >= w.days - 2 && daysUntil <= w.days + 2) {
            const { data: existing, error: lookupError } = await supabase
              .from('expiry_notification_logs')
              .select('id')
              .eq('athlete_id', athlete.id)
              .eq('notification_type', notifType)
              .eq('expiry_date', athlete.insurance_expiry_date).eq('status', 'sent')
              .maybeSingle();

            if (lookupError) throw new Error('Journal de rappel non vérifié.');
            if (existing) {
              skippedCount++;
              results.push({ athleteId: athlete.id, type: notifType, status: 'skipped' });
              continue;
            }

            if (!dryRun) {
              const formattedExpiry = expiryDate.toLocaleDateString('fr-FR', {
                day: '2-digit',
                month: 'long',
                year: 'numeric',
              });

              const recipients = [
                ...(athlete.email ? [athlete.email] : []),
                ...(club?.email ? [club.email] : []),
              ].filter(Boolean);

              // Insert in-app notification for the athlete
              if (athlete.user_id) {
                const { data: notificationId, error: notificationError } = await supabase.rpc('create_license_expiry_inapp_notification', {
                  p_athlete_user_id: athlete.user_id,
                  p_athlete_name: athlete.full_name ?? '',
                  p_expiry_type: 'insurance',
                  p_days_left: daysUntil,
                  p_expiry_date: athlete.insurance_expiry_date,
                });
                if (notificationError || typeof notificationId !== 'string') {
                  return NextResponse.json({ success: false, error: 'Notification interne non confirmée ; vérifier le journal avant réessai.' }, { status: 502 });
                }
              }

              await dispatchClaimedBatch(supabase, { p_kind:'insurance', p_athlete:athlete.id, p_subject:athlete.id, p_deadline:athlete.insurance_expiry_date, p_window:w.days }, async () => {
              for (const recipientEmail of new Set(recipients)) {
                const emailPayload = {
                  alertType: 'insurance_expiry_alert',
                  subject: `[TKD365] ⚠️ Assurance expirant dans ${daysUntil} jour(s) — ${athlete.full_name}`,
                  title: `Alerte expiration d'assurance — J-${daysUntil}`,
                  body: `L'assurance de l'athlète ${athlete.full_name} expire dans ${daysUntil} jour(s) (${formattedExpiry}). Veuillez procéder au renouvellement avant la date d'échéance.`,
                  details: {
                    'Athlète': athlete.full_name ?? '—',
                    'Club': club?.name ?? '—',
                    "Date d'expiration": formattedExpiry,
                    'Jours restants': `${daysUntil} jour(s)`,
                    'Assurance valide': athlete.insurance_valid ? 'Oui' : 'Non',
                  },
                  recipientEmail,
                  ctaLabel: 'Renouveler l\'assurance',
                  ctaUrl: `${siteUrl}/athlete-license-renewal`,
                };
                const { error } = await supabase.functions.invoke('send-email-alert', { body: emailPayload });
                if (error) throw new Error('Livraison externe non confirmée.');
              }

              });

              // Log the notification
              const { error: logError } = await supabase.from('expiry_notification_logs').upsert(
                {
                  athlete_id: athlete.id,
                  notification_type: notifType,
                  expiry_date: athlete.insurance_expiry_date,
                  sent_to_email: athlete.email,
                  sent_to_club_email: club?.email,
                  athlete_name: athlete.full_name,
                  club_name: club?.name,
                  status: 'sent',
                },
                { onConflict: 'athlete_id,notification_type,expiry_date', ignoreDuplicates: true }
              );

              if (logError) throw new Error('Journal de livraison non confirmé.');
              sentCount++;
              results.push({ athleteId: athlete.id, type: notifType, status: 'sent' });
            } else {
              results.push({ athleteId: athlete.id, type: notifType, status: 'dry_run' });
            }
          }
        }
      }
    }

    return NextResponse.json({
      success: true,
      dryRun,
      sent: dryRun ? 0 : sentCount,
      skipped: skippedCount,
      preview: dryRun ? results : undefined,
      total: results.length,
    });
  } catch (err: unknown) {
    return NextResponse.json({ success: false, error: 'Exécution de rappel non confirmée.' }, { status: 502 });
  }
}

/**
 * GET /api/email/expiry-notifications
 * Returns a summary of upcoming expirations (preview without sending).
 */
export async function GET() {
  try {
    const supabase = await createClient();
    const { data: authorized, error: authError } = await supabase.rpc('phase375_federal_actor');
    if (authError || authorized !== true) return NextResponse.json({ success: false, error: 'Autorité fédérale requise.' }, { status: 403 });
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);

    const in7  = new Date(today); in7.setUTCDate(in7.getUTCDate() + 7);
    const in15 = new Date(today); in15.setUTCDate(in15.getUTCDate() + 15);
    const in30 = new Date(today); in30.setUTCDate(in30.getUTCDate() + 30);

    const todayStr = today.toISOString().split('T')[0];
    const in30Str  = in30.toISOString().split('T')[0];

    const { data: athletes, error } = await supabase
      .from('athletes')
      .select('id, full_name:name, club_id, license_expiry_date, insurance_expiry_date, license_status, insurance_valid')
      .or(
        `and(license_expiry_date.gte.${todayStr},license_expiry_date.lte.${in30Str}),and(insurance_expiry_date.gte.${todayStr},insurance_expiry_date.lte.${in30Str})`
      );

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    const clubIds = [...new Set((athletes ?? []).map((a) => a.club_id).filter(Boolean))];
    let clubMap: Record<string, string> = {};
    if (clubIds.length > 0) {
      const { data: clubs } = await supabase.from('clubs').select('id, name').in('id', clubIds);
      if (clubs) clubMap = Object.fromEntries(clubs.map((c) => [c.id, c.name]));
    }

    type ExpiryItem = { id: string; name: string; club: string; type: string; expiryDate: string; daysLeft: number };
    const expiring7:  ExpiryItem[] = [];
    const expiring15: ExpiryItem[] = [];
    const expiring30: ExpiryItem[] = [];

    for (const a of athletes ?? []) {
      const clubName = a.club_id ? (clubMap[a.club_id] ?? '—') : '—';

      const checkExpiry = (dateStr: string, type: string) => {
        const d = new Date(dateStr);
        d.setUTCHours(0, 0, 0, 0);
        const days = Math.round((d.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
        const item: ExpiryItem = { id: a.id, name: a.full_name, club: clubName, type, expiryDate: dateStr, daysLeft: days };
        if (days >= 0 && days <= 7)        expiring7.push(item);
        else if (days > 7 && days <= 15)   expiring15.push(item);
        else if (days > 15 && days <= 30)  expiring30.push(item);
      };

      if (a.license_expiry_date)   checkExpiry(a.license_expiry_date, 'licence');
      if (a.insurance_expiry_date) checkExpiry(a.insurance_expiry_date, 'assurance');
    }

    // Fetch recent notification logs
    const { data: recentLogs } = await supabase
      .from('expiry_notification_logs')
      .select('*')
      .order('sent_at', { ascending: false })
      .limit(50);

    return NextResponse.json({
      success: true,
      summary: {
        expiring7:  expiring7.length,
        expiring15: expiring15.length,
        expiring30: expiring30.length,
        total: expiring7.length + expiring15.length + expiring30.length,
      },
      expiring7,
      expiring15,
      expiring30,
      recentLogs: recentLogs ?? [],
    });
  } catch (err: unknown) {
    return NextResponse.json({ success: false, error: 'Exécution de rappel non confirmée.' }, { status: 502 });
  }
}
