// @ts-nocheck -- ported as-is from the original Next.js app (which built with ignoreBuildErrors)
import { getSiteUrl } from '../../../requestContext';
import { NextRequest, NextResponse } from '../../../next-server';
import { createClient } from '../../../supabaseServer';

// POST /api/email/payment-approved
// Body: {
//   athleteName, athleteEmail, status: 'approved'|'rejected',
//   competitionName, competitionDate?, venue?, categoryName?,
//   paymentRef?, paymentAmount?, paymentMethod?,
//   rejectionReason?, reviewedBy?
// }
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      athleteName,
      athleteEmail,
      status,
      competitionName,
      competitionDate,
      venue,
      categoryName,
      paymentRef,
      paymentAmount,
      paymentMethod,
      rejectionReason,
      reviewedBy,
    } = body;

    if (!athleteName || !athleteEmail || !status || !competitionName) {
      return NextResponse.json(
        { success: false, error: 'athleteName, athleteEmail, status, and competitionName are required' },
        { status: 400 }
      );
    }

    if (!['approved', 'rejected'].includes(status)) {
      return NextResponse.json(
        { success: false, error: 'status must be "approved" or "rejected"' },
        { status: 400 }
      );
    }

    const supabase = await createClient();
    const siteUrl = getSiteUrl() ?? 'https://tkdplatfor6426.builtwithrocket.new';
    const isApproved = status === 'approved';

    const details: Record<string, string> = {
      'Athlète': athleteName,
      'Compétition': competitionName,
    };
    if (categoryName) details['Catégorie'] = categoryName;
    if (competitionDate) details['Date compétition'] = competitionDate;
    if (venue) details['Lieu'] = venue;
    if (paymentRef) details['Référence paiement'] = paymentRef;
    if (paymentAmount) details['Montant'] = `${Number(paymentAmount).toLocaleString('fr-FR')} FCFA`;
    if (paymentMethod) details['Méthode'] = paymentMethod;
    details['Décision'] = isApproved ? '✅ Paiement approuvé' : '❌ Paiement rejeté';
    if (!isApproved && rejectionReason) details['Motif'] = rejectionReason;
    details['Traité par'] = reviewedBy || 'Administration fédérale';

    const emailPayload = {
      alertType: isApproved ? 'payment_receipt' : 'dossier_rejected',
      subject: isApproved
        ? `[TKD365] ✅ Paiement approuvé — Inscription confirmée · ${competitionName}`
        : `[TKD365] ❌ Paiement non validé — ${competitionName}`,
      title: isApproved
        ? '✅ Votre paiement a été approuvé' :'❌ Votre paiement n\'a pas pu être validé',
      body: isApproved
        ? `Bonjour ${athleteName},\n\nVotre paiement pour la compétition "${competitionName}" a été vérifié et approuvé par l'administration. Votre inscription est désormais confirmée. Bonne chance lors de la compétition !`
        : `Bonjour ${athleteName},\n\nNous avons examiné votre soumission de paiement pour la compétition "${competitionName}" mais nous n'avons pas pu la valider. Veuillez consulter le motif ci-dessous et soumettre à nouveau si nécessaire.`,
      details,
      recipientEmail: athleteEmail,
      recipientName: athleteName,
      ...(isApproved
        ? {
            ctaLabel: 'Voir mon inscription',
            ctaUrl: `${siteUrl}/athlete-competition-hub`,
          }
        : {
            ctaLabel: 'Soumettre à nouveau',
            ctaUrl: `${siteUrl}/athlete-competition-hub`,
          }),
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
