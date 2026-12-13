// @ts-nocheck -- ported as-is from the original Next.js app (which built with ignoreBuildErrors)
import { getSiteUrl } from '../../../requestContext';
import { NextRequest, NextResponse } from '../../../next-server';
import { createClient } from '../../../supabaseServer';

// POST /api/email/enrollment-confirmed
// Body: {
//   athleteName, athleteEmail,
//   competitionName, competitionDate?, venue?, categoryName?,
//   entryFee?, paymentRef?, clubName?, confirmationCode?
// }
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      athleteName,
      athleteEmail,
      competitionName,
      competitionDate,
      venue,
      categoryName,
      entryFee,
      paymentRef,
      clubName,
      confirmationCode,
    } = body;

    if (!athleteName || !athleteEmail || !competitionName) {
      return NextResponse.json(
        { success: false, error: 'athleteName, athleteEmail, and competitionName are required' },
        { status: 400 }
      );
    }

    const supabase = await createClient();
    const siteUrl = getSiteUrl() ?? 'https://tkdplatfor6426.builtwithrocket.new';

    const details: Record<string, string> = {
      'Athlète': athleteName,
      'Compétition': competitionName,
    };
    if (categoryName) details['Catégorie'] = categoryName;
    if (competitionDate) details['Date'] = competitionDate;
    if (venue) details['Lieu'] = venue;
    if (clubName) details['Club'] = clubName;
    if (entryFee) details['Frais d\'inscription'] = `${Number(entryFee).toLocaleString('fr-FR')} FCFA`;
    if (paymentRef) details['Référence paiement'] = paymentRef;
    if (confirmationCode) details['Code confirmation'] = confirmationCode;
    details['Statut'] = '✅ Inscription confirmée';

    const emailPayload = {
      alertType: 'competition_registration_confirmation',
      subject: `[TKD365] 🎉 Inscription confirmée — ${competitionName}`,
      title: '🎉 Votre inscription est confirmée !',
      body: `Bonjour ${athleteName},\n\nNous avons le plaisir de vous confirmer votre inscription à la compétition "${competitionName}". Votre dossier a été validé et votre place est réservée. Préparez-vous bien et bonne chance !`,
      details,
      recipientEmail: athleteEmail,
      recipientName: athleteName,
      ctaLabel: 'Voir les détails de la compétition',
      ctaUrl: `${siteUrl}/athlete-competition-hub`,
    };

    const { data, error } = await supabase.functions.invoke('send-email-alert', {
      body: emailPayload,
    });

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true, data });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
