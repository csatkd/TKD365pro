// @ts-nocheck -- ported as-is from the original Next.js app (which built with ignoreBuildErrors)
import { getSiteUrl } from '../../../requestContext';
import { NextRequest, NextResponse } from '../../../next-server';
import { createClient } from '../../../supabaseServer';

/**
 * POST /api/email/belt-exam-invitation
 * Sends belt exam invitation emails to candidates.
 *
 * Body: {
 *   sessionId: string;
 *   sessionTitle: string;
 *   examDate: string;
 *   examTime?: string;
 *   location?: string;
 *   targetBelt: string;
 *   ageCategory: string;
 *   candidates: Array<{ id: string; fullName: string; email: string; currentBelt: string; }>
 * }
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      sessionId,
      sessionTitle,
      examDate,
      examTime,
      location,
      targetBelt,
      ageCategory,
      candidates,
    } = body;

    if (!sessionId || !sessionTitle || !examDate || !targetBelt || !candidates?.length) {
      return NextResponse.json(
        { success: false, error: 'sessionId, sessionTitle, examDate, targetBelt, and candidates are required' },
        { status: 400 }
      );
    }

    const supabase = await createClient();
    const siteUrl = getSiteUrl() ?? 'https://tkdplatfor6426.builtwithrocket.new';

    const formattedDate = new Date(examDate).toLocaleDateString('fr-FR', {
      weekday: 'long',
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });

    const results: { candidateId: string; success: boolean; error?: string }[] = [];

    for (const candidate of candidates) {
      if (!candidate.email) {
        results.push({ candidateId: candidate.id, success: false, error: 'No email address' });
        continue;
      }

      const emailPayload = {
        alertType: 'belt_exam_invitation',
        subject: `[TKD365] Convocation — ${sessionTitle} — ${formattedDate}`,
        title: 'Convocation à l\'examen de passage de ceinture',
        body: `Vous êtes convoqué(e) à l'examen de passage de ceinture organisé par la Fédération Tunisienne de Taekwondo. Veuillez vous présenter à l'heure indiquée avec votre licence et votre tenue réglementaire.`,
        details: {
          'Examen': sessionTitle,
          'Ceinture visée': targetBelt,
          'Catégorie d\'âge': ageCategory,
          'Date': formattedDate,
          ...(examTime ? { 'Heure': examTime } : {}),
          ...(location ? { 'Lieu': location } : {}),
          'Candidat(e)': candidate.fullName,
          'Ceinture actuelle': candidate.currentBelt ?? 'Non renseignée',
        },
        recipientEmail: candidate.email,
        recipientName: candidate.fullName,
        ctaLabel: 'Accéder à mon espace',
        ctaUrl: `${siteUrl}/sign-up-login-screen`,
      };

      const { error } = await supabase.functions.invoke('send-email-alert', {
        body: emailPayload,
      });

      if (error) {
        results.push({ candidateId: candidate.id, success: false, error: error.message });
      } else {
        // Mark invitation as sent in DB
        await supabase
          .from('belt_exam_candidates')
          .update({ invitation_sent: true, invitation_sent_at: new Date().toISOString() })
          .eq('id', candidate.id);

        results.push({ candidateId: candidate.id, success: true });
      }
    }

    const successCount = results.filter((r) => r.success).length;
    const failCount = results.filter((r) => !r.success).length;

    return NextResponse.json({
      success: true,
      sent: successCount,
      failed: failCount,
      results,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
