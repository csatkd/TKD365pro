// @ts-nocheck -- ported as-is from the original Next.js app (which built with ignoreBuildErrors)
import { getSiteUrl } from '../../../requestContext';
import { NextRequest, NextResponse } from '../../../next-server';
import { createClient } from '../../../supabaseServer';

// POST /api/email/tatami-assignment
// Body: { arbiterName, arbiterEmail, competitionName, tatamiNumber, categoryName?, timeStart?, timeEnd?, assignedBy? }
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      arbiterName,
      arbiterEmail,
      competitionName,
      tatamiNumber,
      categoryName,
      timeStart,
      timeEnd,
      assignedBy,
    } = body;

    if (!arbiterName || !competitionName || !tatamiNumber) {
      return NextResponse.json(
        { success: false, error: 'arbiterName, competitionName, and tatamiNumber are required' },
        { status: 400 }
      );
    }

    const supabase = await createClient();
    const siteUrl = getSiteUrl() ?? 'https://tkdplatfor6426.builtwithrocket.new';

    const emailPayload = {
      alertType: 'designation_assignment',
      subject: `[TKD365] 📋 Assignation Tatami ${tatamiNumber} — ${competitionName}`,
      title: `Assignation au Tatami ${tatamiNumber}`,
      body: `Bonjour ${arbiterName},\n\nVous avez été assigné(e) au Tatami ${tatamiNumber} pour la compétition ci-dessous. Veuillez prendre note de votre affectation et confirmer votre présence.`,
      details: {
        'Arbitre': arbiterName,
        'Compétition': competitionName,
        'Tatami assigné': `Tatami ${tatamiNumber}`,
        ...(categoryName ? { 'Catégorie': categoryName } : {}),
        ...(timeStart ? { 'Heure de début': new Date(timeStart).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) } : {}),
        ...(timeEnd ? { 'Heure de fin': new Date(timeEnd).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) } : {}),
        'Assigné par': assignedBy || 'Staff fédéral TKD365',
        'Statut': '✅ Confirmé',
      },
      ...(arbiterEmail ? { recipientEmail: arbiterEmail } : {}),
      recipientName: arbiterName,
      ctaLabel: 'Voir mon planning',
      ctaUrl: `${siteUrl}/arbiter-tatami-scoring`,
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
