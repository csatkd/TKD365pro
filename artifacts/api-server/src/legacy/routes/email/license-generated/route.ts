// @ts-nocheck -- ported as-is from the original Next.js app (which built with ignoreBuildErrors)
import { getSiteUrl } from '../../../requestContext';
import { NextRequest, NextResponse } from '../../../next-server';
import { createClient } from '../../../supabaseServer';

/**
 * POST /api/email/license-generated
 * Sends the federal license number + PDF download instructions to the athlete.
 *
 * Body: {
 *   athleteName: string;
 *   athleteEmail: string;
 *   licenseNumber: string;
 *   discipline?: string;
 *   category?: string;
 *   beltGrade?: string;
 *   clubName?: string;
 *   issuedAt: string;       // ISO date string
 *   validUntil: string;     // ISO date string
 *   registrationId: string; // for PDF download link
 * }
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      athleteName,
      athleteEmail,
      licenseNumber,
      discipline,
      category,
      beltGrade,
      clubName,
      issuedAt,
      validUntil,
      registrationId,
    } = body;

    if (!athleteName || !athleteEmail || !licenseNumber) {
      return NextResponse.json(
        { success: false, error: 'athleteName, athleteEmail, and licenseNumber are required' },
        { status: 400 }
      );
    }

    const supabase = await createClient();
    const siteUrl = getSiteUrl() ?? 'https://tkdplatfor6426.builtwithrocket.new';

    const formatDate = (d: string | null) => {
      if (!d) return '—';
      return new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });
    };

    const details: Record<string, string> = {
      'Athlète': athleteName,
      'Numéro de licence': licenseNumber,
    };
    if (discipline) details['Discipline'] = discipline.charAt(0).toUpperCase() + discipline.slice(1);
    if (category) details['Catégorie'] = category;
    if (beltGrade) details['Ceinture'] = beltGrade;
    if (clubName) details['Club'] = clubName;
    if (issuedAt) details["Date d'émission"] = formatDate(issuedAt);
    if (validUntil) details['Valide jusqu\'au'] = formatDate(validUntil);
    details['Statut'] = '✅ LICENCE ACTIVE';

    const emailPayload = {
      alertType: 'dossier_approved',
      subject: `[TKD365] 🎖️ Votre licence fédérale — ${licenseNumber}`,
      title: '🎖️ Votre licence fédérale est prête',
      body: `Bonjour ${athleteName},\n\nFélicitations ! Votre dossier d'inscription a été approuvé et votre licence fédérale TKD365 a été générée. Vous trouverez ci-dessous votre numéro de licence officiel ainsi que les détails de votre accréditation.\n\nConservez précieusement ce numéro — il vous sera demandé lors de toutes vos participations aux compétitions officielles.`,details,recipientEmail: athleteEmail,recipientName: athleteName,ctaLabel: 'Accéder à mon espace athlète',
      ctaUrl: `${siteUrl}/athlete-personal-dashboard`,
    };

    const { data, error } = await supabase.functions.invoke('send-email-alert', {
      body: emailPayload,
    });

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    // Mark license email as sent in license_registry
    if (registrationId) {
      await supabase
        .from('license_registry')
        .update({ license_email_sent: true, license_email_sent_at: new Date().toISOString() })
        .eq('registration_id', registrationId);
    }

    return NextResponse.json({ success: true, data });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
