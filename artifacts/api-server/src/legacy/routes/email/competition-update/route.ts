// @ts-nocheck -- ported as-is from the original Next.js app (which built with ignoreBuildErrors)
import { getSiteUrl } from '../../../requestContext';
import { NextRequest, NextResponse } from '../../../next-server';
import { createClient } from '../../../supabaseServer';

// POST /api/email/competition-update
// Body: {
//   competitionName, competitionId?,
//   updatedFields: { label: string; oldValue?: string; newValue: string }[],
//   updateType: 'details' | 'date' | 'venue' | 'status' | 'general',
//   recipientEmail?, recipientName?,
//   notifyAllRegistered?: boolean  — if true, fetch all registered athletes from DB
// }
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      competitionName,
      competitionId,
      updatedFields,
      updateType,
      recipientEmail,
      recipientName,
      notifyAllRegistered,
    } = body;

    if (!competitionName || !updatedFields || !Array.isArray(updatedFields) || updatedFields.length === 0) {
      return NextResponse.json(
        { success: false, error: 'competitionName and updatedFields (array) are required' },
        { status: 400 }
      );
    }

    const supabase = await createClient();
    const siteUrl = getSiteUrl() ?? 'https://tkdplatfor6426.builtwithrocket.new';

    const updateTypeLabels: Record<string, string> = {
      details: 'Mise à jour des informations',
      date: 'Changement de date',
      venue: 'Changement de lieu',
      status: 'Changement de statut',
      general: 'Mise à jour générale',
    };

    const updateLabel = updateTypeLabels[updateType ?? 'general'] ?? 'Mise à jour';

    // Build details from updatedFields
    const details: Record<string, string> = {
      'Compétition': competitionName,
      'Type de modification': updateLabel,
    };
    updatedFields.forEach((f: { label: string; oldValue?: string; newValue: string }) => {
      details[f.label] = f.oldValue
        ? `${f.oldValue} → ${f.newValue}`
        : f.newValue;
    });

    const buildAndSendEmail = async (toEmail: string, toName: string) => {
      const emailPayload = {
        alertType: 'schedule_change',
        subject: `[TKD365] 📢 Mise à jour — ${competitionName}`,
        title: `📢 ${updateLabel} — ${competitionName}`,
        body: `Bonjour ${toName},\n\nDes informations concernant la compétition "${competitionName}" à laquelle vous êtes inscrit(e) ont été mises à jour. Veuillez consulter les détails ci-dessous et vous assurer d'en tenir compte.`,details,recipientEmail: toEmail,recipientName: toName,ctaLabel: 'Voir la compétition',
        ctaUrl: `${siteUrl}/athlete-competition-hub`,
      };

      return supabase.functions.invoke('send-email-alert', { body: emailPayload });
    };

    // If notifyAllRegistered and competitionId provided, fetch all registered athletes
    if (notifyAllRegistered && competitionId) {
      const { data: entries, error: fetchErr } = await supabase
        .from('competition_public_entries')
        .select('athlete_full_name, submitter_email')
        .eq('competition_id', competitionId)
        .in('entry_status', ['approved', 'confirmed', 'pending'])
        .not('submitter_email', 'is', null);

      if (fetchErr) {
        return NextResponse.json({ success: false, error: fetchErr.message }, { status: 500 });
      }

      const athletes = (entries ?? []) as { athlete_full_name: string; submitter_email: string }[];
      const results = await Promise.allSettled(
        athletes.map((a) => buildAndSendEmail(a.submitter_email, a.athlete_full_name))
      );

      const sent = results.filter((r) => r.status === 'fulfilled').length;
      const failed = results.filter((r) => r.status === 'rejected').length;

      return NextResponse.json({ success: true, sent, failed, total: athletes.length });
    }

    // Single recipient mode
    if (!recipientEmail) {
      return NextResponse.json(
        { success: false, error: 'recipientEmail is required when notifyAllRegistered is false' },
        { status: 400 }
      );
    }

    const { data, error } = await buildAndSendEmail(recipientEmail, recipientName ?? recipientEmail);

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true, data });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
