// @ts-nocheck -- ported as-is from the original Next.js app (which built with ignoreBuildErrors)
import { getSiteUrl } from '../../../requestContext';
import { NextRequest, NextResponse } from '../../../next-server';
import { createClient } from '../../../supabaseServer';

/**
 * POST /api/coach/send-renewal-reminder
 * Sends a licence renewal reminder from a coach to a specific athlete.
 *
 * Body: {
 *   athleteId: string;
 *   athleteName: string;
 *   athleteEmail?: string;
 *   coachName: string;
 *   expiryDate: string;
 *   expiryType: 'licence' | 'assurance';
 *   daysUntilExpiry: number;
 * }
 */
export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const body = await req.json();

    const {
      athleteId,
      athleteName,
      athleteEmail,
      coachName,
      expiryDate,
      expiryType,
      daysUntilExpiry,
    } = body;

    if (!athleteId || !athleteName || !coachName || !expiryDate || !expiryType) {
      return NextResponse.json({ success: false, error: 'Missing required fields' }, { status: 400 });
    }

    const siteUrl = getSiteUrl() ?? 'https://tkdplatfor6426.builtwithrocket.new';

    // Fetch athlete email if not provided
    let recipientEmail = athleteEmail;
    if (!recipientEmail) {
      const { data: athlete } = await supabase
        .from('athletes')
        .select('email')
        .eq('id', athleteId)
        .maybeSingle();
      recipientEmail = athlete?.email;
    }

    const typeLabel = expiryType === 'licence' ? 'licence' : 'assurance';
    const formattedExpiry = new Date(expiryDate).toLocaleDateString('fr-FR', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });

    const emailsSent: string[] = [];

    if (recipientEmail) {
      const emailPayload = {
        alertType: 'coach_renewal_reminder',
        subject: `[TKD365] Rappel de renouvellement de ${typeLabel} — Action requise`,
        title: `Rappel de renouvellement de ${typeLabel}`,
        body: `Votre coach ${coachName} vous rappelle que votre ${typeLabel} expire ${daysUntilExpiry <= 0 ? 'aujourd\'hui ou est déjà expirée' : `dans ${daysUntilExpiry} jour(s)`}. Veuillez procéder au renouvellement dès que possible pour rester éligible aux compétitions.`,
        details: {
          'Athlète': athleteName,
          'Type': typeLabel.charAt(0).toUpperCase() + typeLabel.slice(1),
          "Date d'expiration": formattedExpiry,
          'Jours restants': daysUntilExpiry > 0 ? `${daysUntilExpiry} jour(s)` : 'Expirée',
          'Envoyé par': coachName,
        },
        recipientEmail,
        ctaLabel: 'Renouveler ma licence',
        ctaUrl: `${siteUrl}/athlete-license-renewal`,
      };

      await supabase.functions.invoke('send-email-alert', { body: emailPayload });
      emailsSent.push(recipientEmail);
    }

    // Log the reminder in notifications table
    await supabase.from('notifications').insert({
      user_id: athleteId,
      type: 'licence_renewal_reminder',
      title: `Rappel de renouvellement de ${typeLabel}`,
      message: `Votre coach ${coachName} vous rappelle que votre ${typeLabel} expire le ${formattedExpiry}. Veuillez procéder au renouvellement.`,
      is_read: false,
      metadata: {
        coach_name: coachName,
        expiry_type: expiryType,
        expiry_date: expiryDate,
        days_until_expiry: daysUntilExpiry,
        sent_via: 'coach_matching_portal',
      },
    }).then(() => {});

    return NextResponse.json({
      success: true,
      emailsSent: emailsSent.length,
      notificationCreated: true,
      message: `Rappel envoyé à ${athleteName}`,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
