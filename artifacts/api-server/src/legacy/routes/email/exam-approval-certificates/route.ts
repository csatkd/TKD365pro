// @ts-nocheck -- ported as-is from the original Next.js app (which built with ignoreBuildErrors)
import { getSiteUrl } from '../../../requestContext';
import { NextRequest, NextResponse } from '../../../next-server';
import { createClient } from '../../../supabaseServer';

/**
 * POST /api/email/exam-approval-certificates
 * Auto-generates license + belt grade certificate PDFs (HTML printable)
 * and sends them via Resend to each candidate after exam session approval.
 *
 * Body: {
 *   sessionId: string;
 *   sessionTitle: string;
 *   examDate: string;
 *   examTime?: string;
 *   location?: string;
 *   targetBelt: string;
 *   targetBeltId: string;
 *   candidates: Array<{
 *     id: string;
 *     fullName: string;
 *     email: string;
 *     currentBelt: string;
 *     licenceNo?: string;
 *     clubName?: string;
 *     dateOfBirth?: string;
 *   }>
 * }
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
            <p style="margin:4px 0 0;font-size:11px;color:#93c5fd;letter-spacing:1.5px;text-transform:uppercase">Fédération Tunisienne de Taekwondo</p>
          </td>
        </tr>

        <!-- Approval Banner -->
        <tr>
          <td style="background:linear-gradient(135deg,#ecfdf5,#d1fae5);padding:20px 32px;text-align:center;border-bottom:3px solid #10b981">
            <div style="font-size:40px;margin-bottom:6px">🎉</div>
            <h1 style="margin:0;font-size:22px;font-weight:800;color:#065f46">Session d'examen approuvée !</h1>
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
                          <td style="padding:0 0 10px;font-size:16px;font-weight:800;color:#1e3a5f">${fullName}</td>
                        </tr>
                        <tr>
                          <td style="padding:6px 0;font-size:11px;color:#64748b;font-weight:600;text-transform:uppercase;letter-spacing:0.5px">Club</td>
                        </tr>
                        <tr>
                          <td style="padding:0 0 10px;font-size:13px;font-weight:600;color:#374151">${clubName || '—'}</td>
                        </tr>
                        <tr>
                          <td style="padding:6px 0;font-size:11px;color:#64748b;font-weight:600;text-transform:uppercase;letter-spacing:0.5px">Grade obtenu</td>
                        </tr>
                        <tr>
                          <td style="padding:0;font-size:14px;font-weight:700;color:#7c3aed">${targetBelt}</td>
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
                            <span style="font-size:15px;font-weight:900;color:#1e3a5f;font-family:monospace;background:#eff6ff;padding:4px 10px;border-radius:6px;border:1px solid #bfdbfe">${licenceNo}</span>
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
                          <td style="padding:0;font-size:13px;font-weight:600;color:#374151">${location || '—'}</td>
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
                <p style="margin:8px 0;font-size:20px;font-weight:900;color:#4c1d95">${fullName}</p>
                <p style="margin:0;font-size:11px;color:#7c3aed;font-weight:600;text-transform:uppercase;letter-spacing:1px">a réussi l'examen de passage de grade</p>
                <div style="margin:16px auto;display:inline-block;background:#7c3aed;color:#ffffff;padding:10px 28px;border-radius:50px;font-size:16px;font-weight:800;letter-spacing:1px">
                  ${targetBelt}
                </div>
              </div>
              <!-- Certificate details -->
              <div style="padding:16px 20px;background:#fafbff">
                <table width="100%" cellpadding="0" cellspacing="0">
                  <tr>
                    <td style="padding:5px 0;font-size:12px;color:#64748b;font-weight:600;width:40%">Session d'examen</td>
                    <td style="padding:5px 0;font-size:12px;color:#1e3a5f;font-weight:700">${sessionTitle}</td>
                  </tr>
                  <tr>
                    <td style="padding:5px 0;font-size:12px;color:#64748b;font-weight:600">Date</td>
                    <td style="padding:5px 0;font-size:12px;color:#1e3a5f;font-weight:700">${formattedDate}</td>
                  </tr>
                  <tr>
                    <td style="padding:5px 0;font-size:12px;color:#64748b;font-weight:600">Lieu</td>
                    <td style="padding:5px 0;font-size:12px;color:#1e3a5f;font-weight:700">${location || '—'}</td>
                  </tr>
                  <tr>
                    <td style="padding:5px 0;font-size:12px;color:#64748b;font-weight:600">Club</td>
                    <td style="padding:5px 0;font-size:12px;color:#1e3a5f;font-weight:700">${clubName || '—'}</td>
                  </tr>
                  <tr>
                    <td style="padding:5px 0;font-size:12px;color:#64748b;font-weight:600">N° de licence</td>
                    <td style="padding:5px 0;font-size:12px;color:#7c3aed;font-weight:800;font-family:monospace">${licenceNo}</td>
                  </tr>
                </table>
                <!-- Official stamp area -->
                <div style="margin-top:16px;padding:12px 16px;background:#faf5ff;border:1px dashed #c4b5fd;border-radius:10px;text-align:center">
                  <p style="margin:0;font-size:11px;color:#7c3aed;font-weight:700;text-transform:uppercase;letter-spacing:1px">🏛️ Fédération Tunisienne de Taekwondo</p>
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
            <a href="${siteUrl}/athlete-personal-dashboard"
               style="display:inline-block;background:linear-gradient(135deg,#1e3a5f,#2d5a8e);color:#ffffff;padding:13px 32px;border-radius:10px;font-size:14px;font-weight:700;text-decoration:none;letter-spacing:0.3px">
              🏠 Accéder à mon espace athlète
            </a>
          </td>
        </tr>

        <!-- Footer -->
        <tr>
          <td style="padding:16px 32px;border-top:1px solid #e2e8f0;text-align:center;background:#f8fafc">
            <p style="margin:0;font-size:11px;color:#94a3b8">Cet email a été envoyé automatiquement par TKD365 Platform.</p>
            <p style="margin:4px 0 0;font-size:11px;color:#94a3b8">© ${year} Fédération Tunisienne de Taekwondo — <a href="${siteUrl}" style="color:#3b82f6;text-decoration:none">tkd365.pro</a></p>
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
    const {
      sessionId,
      sessionTitle,
      examDate,
      examTime,
      location,
      targetBelt,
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
    const resendApiKey = process.env.RESEND_API_KEY;
    const fromEmail = process.env.FROM_EMAIL ?? 'onboarding@resend.dev';

    if (!resendApiKey || resendApiKey === 'your-resend-api-key-here') {
      return NextResponse.json(
        { success: false, error: 'RESEND_API_KEY not configured' },
        { status: 503 }
      );
    }

    const results: { candidateId: string; success: boolean; error?: string }[] = [];

    for (const candidate of candidates) {
      if (!candidate.email) {
        results.push({ candidateId: candidate.id, success: false, error: 'No email address' });
        continue;
      }

      // Generate a licence number if not provided
      const licenceNo = candidate.licenceNo
        || `TKD-${new Date().getFullYear()}-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;

      const html = buildLicenseCertificateHtml({
        fullName: candidate.fullName,
        licenceNo,
        targetBelt,
        clubName: candidate.clubName || '',
        examDate,
        sessionTitle,
        location: location || '',
        siteUrl,
      });

      const subject = `[TKD365] 🎉 Session approuvée — Vos documents officiels : Licence & Certificat ${targetBelt}`;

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
        await supabase
          .from('exam_certificate_emails')
          .upsert({
            session_id: sessionId,
            candidate_id: candidate.id,
            email: candidate.email,
            full_name: candidate.fullName,
            target_belt: targetBelt,
            licence_no: licenceNo,
            sent_at: new Date().toISOString(),
            resend_email_id: resendData.id ?? null,
          }, { onConflict: 'session_id,candidate_id' });

        results.push({ candidateId: candidate.id, success: true });
      } catch (sendErr: unknown) {
        const msg = sendErr instanceof Error ? sendErr.message : 'Send error';
        results.push({ candidateId: candidate.id, success: false, error: msg });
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
