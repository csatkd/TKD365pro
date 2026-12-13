// @ts-nocheck -- ported as-is from the original Next.js app (which built with ignoreBuildErrors)
import { getSiteUrl } from '../../../requestContext';
import { NextRequest, NextResponse } from '../../../next-server';
import { createClient } from '../../../supabaseServer';

// POST /api/email/event-assignment
// Body: {
//   mode: 'assigned' | 'removed'
//   athleteName: string
//   athleteEmail?: string
//   eventTitle: string
//   eventType: string
//   eventDate: string
//   eventVenue?: string
//   eventCity?: string
//   assignedBy?: string
// }
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      mode = 'assigned',
      athleteName,
      athleteEmail,
      eventTitle,
      eventType,
      eventDate,
      eventVenue,
      eventCity,
      assignedBy,
    } = body;

    if (!athleteName || !eventTitle || !eventDate) {
      return NextResponse.json(
        { success: false, error: 'athleteName, eventTitle, and eventDate are required' },
        { status: 400 }
      );
    }

    const supabase = await createClient();
    const siteUrl = getSiteUrl() ?? 'https://tkdplatfor6426.builtwithrocket.new';

    const isAssigned = mode !== 'removed';

    const emailPayload = {
      alertType: isAssigned ? 'designation_assignment' : 'federation_event',
      subject: isAssigned
        ? `[TKD365] ✅ Assignation confirmée — ${eventTitle}`
        : `[TKD365] ❌ Assignation annulée — ${eventTitle}`,
      title: isAssigned
        ? `Confirmation d'assignation à l'événement` : `Retrait de l'assignation à l'événement`,
      body: isAssigned
        ? `Bonjour ${athleteName},\n\nVous avez été assigné(e) à l'événement ci-dessous par le staff fédéral. Veuillez prendre note des détails et vous préparer en conséquence.`
        : `Bonjour ${athleteName},\n\nVotre assignation à l'événement ci-dessous a été annulée par le staff fédéral. Pour toute question, veuillez contacter votre responsable.`,
      details: {
        'Athlète': athleteName,
        'Événement': eventTitle,
        'Discipline': eventType || 'Taekwondo',
        'Date': eventDate,
        ...(eventVenue ? { 'Lieu': eventVenue } : {}),
        ...(eventCity ? { 'Ville': eventCity } : {}),
        'Statut': isAssigned ? '✅ Assigné(e)' : '❌ Retiré(e)',
        'Géré par': assignedBy || 'Staff fédéral TKD365',
      },
      ...(athleteEmail ? { recipientEmail: athleteEmail } : {}),
      recipientName: athleteName,
      ctaLabel: 'Voir mes assignations',
      ctaUrl: `${siteUrl}/athlete-event-assignments`,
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
