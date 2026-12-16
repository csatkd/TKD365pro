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
      athleteName: requestedAthleteName,
      coachName,
      expiryDate,
      expiryType,
      daysUntilExpiry,
    } = body;

    if (!athleteId || !coachName || !expiryDate || !['licence', 'assurance'].includes(expiryType)) {
      return NextResponse.json({ success: false, error: 'Missing required fields' }, { status: 400 });
    }

    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) {
      return NextResponse.json({ success: false, error: 'Authentication required' }, { status: 401 });
    }

    const { data: profile, error: profileError } = await supabase
      .from('user_profiles')
      .select('role, club_id, is_active, is_admin, is_super_admin')
      .eq('id', user.id)
      .maybeSingle();
    if (profileError) {
      return NextResponse.json({ success: false, error: 'Unable to verify account access' }, { status: 500 });
    }
    if (!profile?.is_active) {
      return NextResponse.json({ success: false, error: 'Account access denied' }, { status: 403 });
    }

    const { data: athlete, error: athleteError } = await supabase
      .from('athletes')
      .select('id, name, email, user_id, club_id')
      .eq('id', athleteId)
      .maybeSingle();
    if (athleteError) {
      return NextResponse.json({ success: false, error: 'Unable to verify athlete access' }, { status: 500 });
    }
    if (!athlete) {
      return NextResponse.json({ success: false, error: 'Athlete not found or outside your club' }, { status: 404 });
    }

    const isStaff =
      profile.role === 'federation' ||
      profile.role === 'ligue' ||
      profile.is_admin === true ||
      profile.is_super_admin === true;
    let canAccessAthlete = isStaff;
    const profileClubId = typeof profile.club_id === 'string' ? profile.club_id.trim() : '';
    const athleteClubId = typeof athlete.club_id === 'string' ? athlete.club_id.trim() : '';

    if (!canAccessAthlete && profile.role === 'club') {
      canAccessAthlete = Boolean(profileClubId && athleteClubId && profileClubId === athleteClubId);
    }

    if (!canAccessAthlete && ['coach', 'maitre'].includes(profile.role)) {
      const { data: rosterEntry, error: rosterError } = await supabase
        .from('coach_athlete_roster')
        .select('athlete_id')
        .eq('coach_id', user.id)
        .eq('athlete_id', athlete.id)
        .eq('is_active', true)
        .maybeSingle();
      if (rosterError) {
        return NextResponse.json({ success: false, error: 'Unable to verify athlete access' }, { status: 500 });
      }
      canAccessAthlete = Boolean(
        rosterEntry &&
        profileClubId &&
        athleteClubId &&
        profileClubId === athleteClubId
      );
    }

    if (!canAccessAthlete) {
      return NextResponse.json({ success: false, error: 'Athlete not found or outside your club' }, { status: 404 });
    }

    const verifiedAthleteName = athlete.name || (isStaff ? requestedAthleteName : '');
    if (!verifiedAthleteName) {
      return NextResponse.json({ success: false, error: 'Athlete name is unavailable' }, { status: 422 });
    }

    const siteUrl = getSiteUrl();
    const recipientEmail = athlete.email;

    const typeLabel = expiryType === 'licence' ? 'licence' : 'assurance';
    const formattedExpiry = new Date(expiryDate).toLocaleDateString('fr-FR', {
      day: '2-digit',
      month: '2-digit',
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
          'Athlète': verifiedAthleteName,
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
      message: `Rappel envoyé à ${verifiedAthleteName}`,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
