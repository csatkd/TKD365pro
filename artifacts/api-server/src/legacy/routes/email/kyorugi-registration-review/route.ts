// @ts-nocheck -- ported as-is from the original Next.js app (which built with ignoreBuildErrors)
import { getSiteUrl } from '../../../requestContext';
import { NextRequest, NextResponse } from '../../../next-server';
import { createClient } from '../../../supabaseServer';

// POST /api/email/kyorugi-registration-review
// Body: { athleteName, athleteEmail, clubName, weightCategory, ageCategory, competitionName, status, rejectionReason?, reviewedBy }
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      athleteName,
      athleteEmail,
      clubName,
      weightCategory,
      ageCategory,
      competitionName,
      status,
      rejectionReason,
      reviewedBy,
    } = body;

    if (!athleteName || !athleteEmail || !status) {
      return NextResponse.json(
        { success: false, error: 'athleteName, athleteEmail, and status are required' },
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
    const isApproved = status === 'approved';
    const siteUrl = getSiteUrl() ?? 'https://tkdplatfor6426.builtwithrocket.new';

    const emailPayload = {
      alertType: isApproved ? 'dossier_approved' : 'dossier_rejected',
      subject: isApproved
        ? `[TKD365] ✅ Inscription Kyorugi approuvée — ${athleteName}`
        : `[TKD365] ❌ Inscription Kyorugi non retenue — ${athleteName}`,
      title: isApproved ? 'Inscription Kyorugi approuvée' : 'Inscription Kyorugi non retenue',
      body: isApproved
        ? `Bonjour ${athleteName},\n\nVotre inscription Kyorugi a été examinée et approuvée par le staff fédéral. Vous pouvez maintenant vous préparer pour la compétition.`
        : `Bonjour ${athleteName},\n\nVotre inscription Kyorugi n'a pas pu être retenue. Veuillez consulter le motif ci-dessous et contacter votre club pour plus d'informations.`,
      details: {
        'Athlète': athleteName,
        'Discipline': 'Kyorugi',
        ...(competitionName ? { 'Compétition': competitionName } : {}),
        ...(weightCategory ? { 'Catégorie de poids': weightCategory } : {}),
        ...(ageCategory ? { "Catégorie d'âge": ageCategory } : {}),
        ...(clubName ? { 'Club': clubName } : {}),
        'Décision': isApproved ? '✅ Approuvé' : '❌ Non retenu',
        'Traité par': reviewedBy || 'Staff fédéral TKD365',
        ...(rejectionReason && !isApproved ? { 'Motif': rejectionReason } : {}),
      },
      recipientEmail: athleteEmail,
      recipientName: athleteName,
      ...(isApproved
        ? { ctaLabel: 'Voir mon espace compétition', ctaUrl: `${siteUrl}/athlete-competition-hub` }
        : { ctaLabel: 'Contacter mon club', ctaUrl: `${siteUrl}/kyorugi` }
      ),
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
