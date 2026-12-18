// @ts-nocheck -- ported as-is from the original Next.js app (which built with ignoreBuildErrors)
import { getSiteUrl } from '../../../requestContext';
import { NextRequest, NextResponse } from '../../../next-server';
import { createClient } from '../../../supabaseServer';

const escapeHtml = (value: unknown): string => String(value ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

/**
 * POST /api/email/exam-approval-certificates
 * Sends certificate documents only for officially published successful results.
 * Body: { sessionId: string }
 */

function buildLicenseCertificateHtml(params: {
  fullName: string;
  licenceNo: string;
  targetBelt: string;
  clubName: string;
  examDate: string;
  sessionTitle: string;
  location: string;
  siteUrl: string;
}): string {
  const { fullName, licenceNo, targetBelt, clubName, examDate, sessionTitle, location, siteUrl } = params;
  const safe = {
    fullName: escapeHtml(fullName),
    licenceNo: escapeHtml(licenceNo),
    targetBelt: escapeHtml(targetBelt),
    clubName: escapeHtml(clubName || '—'),
    sessionTitle: escapeHtml(sessionTitle),
    location: escapeHtml(location || '—'),
    siteUrl: escapeHtml(siteUrl),
  };
  const formattedDate = new Date(examDate).toLocaleDateString('fr-FR', {
    day: '2-digit', month: 'long', year: 'numeric',
  });
  const year = new Date().getFullYear();

  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Licence Fédérale & Certificat de Grade — TKD365</title>
</head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:Arial,sans-serif">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:24px 16px">
    <tr><td align="center">
      <table width="620" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.10)">

        <!-- Header -->
        <tr>
          <td style="background:linear-gradient(135deg,#1e3a5f 0%,#2d5a8e 100%);padding:28px 32px;text-align:center">
            <p style="margin:0;font-size:26px;font-weight:900;color:#ffffff;letter-spacing:-0.5px">🥋 TKD365</p>
            <p style="margin:4px 0 0;font-size:11px;color:#93c5fd;letter-spacing:1.5px;text-transform:uppercase">Fédération Ivoirienne de Taekwondo</p>
          </td>
        </tr>

        <!-- Approval Banner -->
        <tr>
          <td style="background:linear-gradient(135deg,#ecfdf5,#d1fae5);padding:20px 32px;text-align:center;border-bottom:3px solid #10b981">
            <div style="font-size:40px;margin-bottom:6px">🎉</div>
            <h1 style="margin:0;font-size:22px;font-weight:800;color:#065f46">Promotion de grade validée !</h1>
            <p style="margin:6px 0 0;font-size:13px;color:#047857">Vos documents officiels sont prêts à imprimer</p>
          </td>
        </tr>

        <!-- ══════════════════════════════════════════════════════════ -->
        <!-- DOCUMENT 1 : LICENCE FÉDÉRALE                            -->
        <!-- ══════════════════════════════════════════════════════════ -->
        <tr>
          <td style="padding:28px 32px 0">
            <div style="border:2px solid #1e3a5f;border-radius:14px;overflow:hidden">
              <!-- Doc header -->
              <div style="background:#1e3a5f;padding:12px 20px;display:flex;align-items:center;justify-content:space-between">
                <span style="color:#ffffff;font-size:14px;font-weight:700;letter-spacing:0.5px">📋 LICENCE FÉDÉRALE OFFICIELLE</span>
                <span style="color:#93c5fd;font-size:11px">Document imprimable</span>
              </div>
              <!-- Doc body -->
              <div style="padding:20px;background:#fafbff">
                <table width="100%" cellpadding="0" cellspacing="0">
                  <tr>
                    <td style="width:50%;vertical-align:top;padding-right:12px">
                      <table cellpadding="0" cellspacing="0" width="100%">
                        <tr>
                          <td style="padding:6px 0;font-size:11px;color:#64748b;font-weight:600;text-transform:uppercase;letter-spacing:0.5px">Titulaire</td>
                        </tr>
                        <tr>
                          <td style="padding:0 0 10px;font-size:16px;font-weight:800;color:#1e3a5f">${safe.fullName}</td>
                        </tr>
                        <tr>
                          <td style="padding:6px 0;font-size:11px;color:#64748b;font-weight:600;text-transform:uppercase;letter-spacing:0.5px">Club</td>
                        </tr>
                        <tr>
                          <td style="padding:0 0 10px;font-size:13px;font-weight:600;color:#374151">${safe.clubName}</td>
                        </tr>
                        <tr>
                          <td style="padding:6px 0;font-size:11px;color:#64748b;font-weight:600;text-transform:uppercase;letter-spacing:0.5px">Grade obtenu</td>
                        </tr>
                        <tr>
                          <td style="padding:0;font-size:14px;font-weight:700;color:#7c3aed">${safe.targetBelt}</td>
                        </tr>
                      </table>
                    </td>
                    <td style="width:50%;vertical-align:top;padding-left:12px;border-left:1px solid #e2e8f0">
                      <table cellpadding="0" cellspacing="0" width="100%">
                        <tr>
                          <td style="padding:6px 0;font-size:11px;color:#64748b;font-weight:600;text-transform:uppercase;letter-spacing:0.5px">N° de licence</td>
                        </tr>
                        <tr>
                          <td style="padding:0 0 10px">
                            <span style="font-size:15px;font-weight:900;color:#1e3a5f;font-family:monospace;background:#eff6ff;padding:4px 10px;border-radius:6px;border:1px solid #bfdbfe">${safe.licenceNo}</span>
                          </td>
                        </tr>
                        <tr>
                          <td style="padding:6px 0;font-size:11px;color:#64748b;font-weight:600;text-transform:uppercase;letter-spacing:0.5px">Date d'examen</td>
                        </tr>
                        <tr>
                          <td style="padding:0 0 10px;font-size:13px;font-weight:600;color:#374151">${formattedDate}</td>
                        </tr>
                        <tr>
                          <td style="padding:6px 0;font-size:11px;color:#64748b;font-weight:600;text-transform:uppercase;letter-spacing:0.5px">Lieu</td>
                        </tr>
                        <tr>
                          <td style="padding:0;font-size:13px;font-weight:600;color:#374151">${safe.location}</td>
                        </tr>
                      </table>
                    </td>
                  </tr>
                </table>
                <!-- Status stamp -->
                <div style="margin-top:16px;padding:10px 16px;background:#f0fdf4;border:1px solid #bbf7d0;border-radius:10px;display:flex;align-items:center;gap:8px">
                  <span style="font-size:18px">✅</span>
                  <div>
                    <p style="margin:0;font-size:12px;font-weight:700;color:#166534">LICENCE ACTIVE — VALIDÉE PAR LA FÉDÉRATION</p>
                    <p style="margin:2px 0 0;font-size:11px;color:#15803d">Saison ${year}–${year + 1} · Discipline : Taekwondo</p>
                  </div>
                </div>
              </div>
            </div>
          </td>
        </tr>

        <!-- Divider -->
        <tr>
          <td style="padding:16px 32px">
            <div style="border-top:2px dashed #e2e8f0;text-align:center;position:relative">
              <span style="background:#ffffff;padding:0 12px;font-size:11px;color:#94a3b8;position:relative;top:-8px">✂ Découpez ici pour séparer les documents</span>
            </div>
          </td>
        </tr>

        <!-- ══════════════════════════════════════════════════════════ -->
        <!-- DOCUMENT 2 : CERTIFICAT DE GRADE DE CEINTURE             -->
        <!-- ══════════════════════════════════════════════════════════ -->
        <tr>
          <td style="padding:0 32px 28px">
            <div style="border:2px solid #7c3aed;border-radius:14px;overflow:hidden">
              <!-- Doc header -->
              <div style="background:linear-gradient(135deg,#7c3aed,#6d28d9);padding:12px 20px">
                <span style="color:#ffffff;font-size:14px;font-weight:700;letter-spacing:0.5px">🥋 CERTIFICAT DE GRADE DE CEINTURE</span>
              </div>
              <!-- Decorative belt banner -->
              <div style="background:linear-gradient(135deg,#faf5ff,#ede9fe);padding:24px 20px;text-align:center;border-bottom:1px solid #ddd6fe">
                <div style="font-size:48px;margin-bottom:8px">🏅</div>
                <p style="margin:0;font-size:11px;color:#7c3aed;font-weight:700;text-transform:uppercase;letter-spacing:2px">Certifie que</p>
                <p style="margin:8px 0;font-size:20px;font-weight:900;color:#4c1d95">${safe.fullName}</p>
                <p style="margin:0;font-size:11px;color:#7c3aed;font-weight:600;text-transform:uppercase;letter-spacing:1px">a réussi l'examen de passage de grade</p>
                <div style="margin:16px auto;display:inline-block;background:#7c3aed;color:#ffffff;padding:10px 28px;border-radius:50px;font-size:16px;font-weight:800;letter-spacing:1px">
                  ${safe.targetBelt}
                </div>
              </div>
              <!-- Certificate details -->
              <div style="padding:16px 20px;background:#fafbff">
                <table width="100%" cellpadding="0" cellspacing="0">
                  <tr>
                    <td style="padding:5px 0;font-size:12px;color:#64748b;font-weight:600;width:40%">Session d'examen</td>
                    <td style="padding:5px 0;font-size:12px;color:#1e3a5f;font-weight:700">${safe.sessionTitle}</td>
                  </tr>
                  <tr>
                    <td style="padding:5px 0;font-size:12px;color:#64748b;font-weight:600">Date</td>
                    <td style="padding:5px 0;font-size:12px;color:#1e3a5f;font-weight:700">${formattedDate}</td>
                  </tr>
                  <tr>
                    <td style="padding:5px 0;font-size:12px;color:#64748b;font-weight:600">Lieu</td>
                    <td style="padding:5px 0;font-size:12px;color:#1e3a5f;font-weight:700">${safe.location}</td>
                  </tr>
                  <tr>
                    <td style="padding:5px 0;font-size:12px;color:#64748b;font-weight:600">Club</td>
                    <td style="padding:5px 0;font-size:12px;color:#1e3a5f;font-weight:700">${safe.clubName}</td>
                  </tr>
                  <tr>
                    <td style="padding:5px 0;font-size:12px;color:#64748b;font-weight:600">N° de licence</td>
                    <td style="padding:5px 0;font-size:12px;color:#7c3aed;font-weight:800;font-family:monospace">${safe.licenceNo}</td>
                  </tr>
                </table>
                <!-- Official stamp area -->
                <div style="margin-top:16px;padding:12px 16px;background:#faf5ff;border:1px dashed #c4b5fd;border-radius:10px;text-align:center">
                  <p style="margin:0;font-size:11px;color:#7c3aed;font-weight:700;text-transform:uppercase;letter-spacing:1px">🏛️ Fédération Ivoirienne de Taekwondo</p>
                  <p style="margin:4px 0 0;font-size:10px;color:#a78bfa">Certifié conforme — TKD365 Platform · ${year}</p>
                  <p style="margin:4px 0 0;font-size:10px;color:#94a3b8">Ce document fait foi lors des compétitions officielles</p>
                </div>
              </div>
            </div>
          </td>
        </tr>

        <!-- Print instructions -->
        <tr>
          <td style="padding:0 32px 20px">
            <div style="background:#fffbeb;border:1px solid #fde68a;border-radius:12px;padding:14px 16px">
              <p style="margin:0;font-size:12px;font-weight:700;color:#92400e">🖨️ Instructions d'impression</p>
              <ul style="margin:8px 0 0;padding-left:18px">
                <li style="font-size:11px;color:#b45309;margin-bottom:3px;line-height:1.5">Imprimez cet email en format A4 (paysage recommandé)</li>
                <li style="font-size:11px;color:#b45309;margin-bottom:3px;line-height:1.5">Découpez les deux documents selon la ligne pointillée</li>
                <li style="font-size:11px;color:#b45309;line-height:1.5">Conservez votre licence pour toutes vos participations officielles</li>
              </ul>
            </div>
          </td>
        </tr>

        <!-- CTA -->
        <tr>
          <td style="padding:0 32px 24px;text-align:center">
            <a href="${safe.siteUrl}/athlete-personal-dashboard"
               style="display:inline-block;background:linear-gradient(135deg,#1e3a5f,#2d5a8e);color:#ffffff;padding:13px 32px;border-radius:10px;font-size:14px;font-weight:700;text-decoration:none;letter-spacing:0.3px">
              🏠 Accéder à mon espace athlète
            </a>
          </td>
        </tr>

        <!-- Footer -->
        <tr>
          <td style="padding:16px 32px;border-top:1px solid #e2e8f0;text-align:center;background:#f8fafc">
            <p style="margin:0;font-size:11px;color:#94a3b8">Cet email a été envoyé automatiquement par TKD365 Platform.</p>
            <p style="margin:4px 0 0;font-size:11px;color:#94a3b8">© ${year} Fédération Ivoirienne de Taekwondo — <a href="${safe.siteUrl}" style="color:#3b82f6;text-decoration:none">TKD365 Pro</a></p>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const sessionId = typeof body?.sessionId === 'string' ? body.sessionId : '';
    if (!sessionId) {
      return NextResponse.json({ success: false, error: 'sessionId is required' }, { status: 400 });
    }

    const supabase = await createClient();
    const siteUrl = getSiteUrl();
    const resendApiKey = process.env.RESEND_API_KEY;
    const fromEmail = process.env.FROM_EMAIL ?? 'onboarding@resend.dev';

    const { data: session, error: sessionError } = await supabase
      .from('exam_sessions')
      .select('id, title, exam_date, exam_time, location, target_belt_id, workflow_status, updated_at')
      .eq('id', sessionId)
      .maybeSingle();
    if (sessionError) throw sessionError;
    if (!session) {
      return NextResponse.json({ success: false, error: 'Session introuvable.' }, { status: 404 });
    }
    if (session.workflow_status !== 'terminée') {
      return NextResponse.json({ success: false, error: 'Les certificats sont disponibles après la publication officielle des résultats.' }, { status: 409 });
    }

    const { data: rankings, error: rankingsError } = await supabase
      .from('exam_final_rankings')
      .select('candidate_id, decision, published, published_at')
      .eq('session_id', sessionId)
      .eq('published', true)
      .eq('decision', 'réussi');
    if (rankingsError) throw rankingsError;

    const publishedRankingByCandidate = new Map(
      (rankings ?? []).map(row => [row.candidate_id, row.published_at]),
    );
    const passedIds = [...new Set(publishedRankingByCandidate.keys())].filter(Boolean);
    if (passedIds.length === 0) {
      return NextResponse.json({ success: true, sent: 0, failed: 0, skipped: 0, message: 'Aucun candidat reçu à certifier.' });
    }

    const { data: candidates, error: candidatesError } = await supabase
      .from('exam_session_candidates')
      .select('id, full_name, email, licence_no, club_name, eligibility_status, override_eligibility')
      .eq('session_id', sessionId)
      .in('id', passedIds);
    if (candidatesError) throw candidatesError;

    const eligibleCandidates = (candidates ?? []).filter(candidate =>
      candidate.email &&
      (candidate.eligibility_status === 'éligible' || candidate.override_eligibility === true)
    );
    const { data: previousEmails, error: previousEmailsError } = await supabase
      .from('exam_certificate_emails')
      .select('candidate_id, sent_at')
      .eq('session_id', sessionId);
    if (previousEmailsError) throw previousEmailsError;
    const previousSentAt = new Map((previousEmails ?? []).map(row => [row.candidate_id, row.sent_at]));
    const recipients = eligibleCandidates.filter(candidate => {
      const sentAt = previousSentAt.get(candidate.id);
      const publishedAt = publishedRankingByCandidate.get(candidate.id) || session.updated_at;
      return !sentAt || !publishedAt || new Date(sentAt).getTime() < new Date(publishedAt).getTime();
    });
    const skipped = Math.max(0, (candidates ?? []).length - recipients.length);

    if (recipients.length === 0) {
      return NextResponse.json({ success: true, sent: 0, failed: 0, skipped, message: 'Aucun nouveau certificat à envoyer.' });
    }

    if (!resendApiKey || resendApiKey === 'your-resend-api-key-here') {
      return NextResponse.json(
        { success: false, error: 'RESEND_API_KEY not configured' },
        { status: 503 }
      );
    }

    const { data: beltData, error: beltError } = await supabase
      .from('belt_config')
      .select('label')
      .eq('belt_id', session.target_belt_id)
      .maybeSingle();
    if (beltError) throw beltError;
    const targetBelt = beltData?.label ?? session.target_belt_id;
    const results: { candidateId: string; success: boolean; error?: string }[] = [];

    for (const candidate of recipients) {
      const licenceNo = candidate.licence_no || 'Non renseigné';
      const html = buildLicenseCertificateHtml({
        fullName: candidate.full_name,
        licenceNo,
        targetBelt,
        clubName: candidate.club_name || '',
        examDate: session.exam_date,
        sessionTitle: session.title,
        location: session.location || '',
        siteUrl,
      });

      const subject = `[TKD365 pro] Grade officiellement obtenu — ${targetBelt}`;

      try {
        const resendRes = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${resendApiKey}`,
          },
          body: JSON.stringify({
            from: `TKD365 <${fromEmail}>`,
            to: [candidate.email],
            subject,
            html,
          }),
        });

        const resendData = await resendRes.json();

        if (!resendRes.ok) {
          throw new Error(resendData?.message ?? 'Resend API error');
        }

        // Track certificate email sent in DB
        const { error: trackingError } = await supabase
          .from('exam_certificate_emails')
          .upsert({
            session_id: sessionId,
            candidate_id: candidate.id,
            email: candidate.email,
            full_name: candidate.full_name,
            target_belt: targetBelt,
            licence_no: candidate.licence_no,
            sent_at: new Date().toISOString(),
            resend_email_id: resendData.id ?? null,
          }, { onConflict: 'session_id,candidate_id' });
        if (trackingError) throw trackingError;

        results.push({ candidateId: candidate.id, success: true });
      } catch (sendErr: unknown) {
        const msg = sendErr instanceof Error ? sendErr.message : 'Send error';
        results.push({ candidateId: candidate.id, success: false, error: msg });
      }
    }

    const successCount = results.filter((r) => r.success).length;
    const failCount = results.filter((r) => !r.success).length;

    return NextResponse.json({
      success: failCount === 0,
      sent: successCount,
      failed: failCount,
      skipped,
      results,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
