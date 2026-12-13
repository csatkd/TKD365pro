// @ts-nocheck -- ported as-is from the original Next.js app (which built with ignoreBuildErrors)
import { getSiteUrl } from '../../../requestContext';
import { NextRequest, NextResponse } from '../../../next-server';
import { createClient } from '../../../supabaseServer';

/**
 * POST /api/email/stage-certificate
 * Generates a PDF certificate (HTML-based) and sends it via email to the participant.
 *
 * Body: {
 *   certificateId: string;
 *   participantName: string;
 *   participantEmail: string;
 *   clubName?: string;
 *   instructor: string;
 *   stageTitle: string;
 *   stageType: string;
 *   stageLevel: string;
 *   startDate: string;
 *   endDate: string;
 *   location: string;
 *   certificationLevel?: string;
 *   certificateNumber: string;
 * }
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      certificateId,
      participantName,
      participantEmail,
      clubName,
      instructor,
      stageTitle,
      stageType,
      stageLevel,
      startDate,
      endDate,
      location,
      certificationLevel,
      certificateNumber,
    } = body;

    if (!participantName || !participantEmail || !stageTitle || !instructor || !certificateNumber) {
      return NextResponse.json(
        { success: false, error: 'participantName, participantEmail, stageTitle, instructor, certificateNumber are required' },
        { status: 400 }
      );
    }

    const supabase = await createClient();
    const siteUrl = getSiteUrl() ?? 'https://tkdplatfor6426.builtwithrocket.new';

    const formatDate = (d: string) => {
      try {
        return new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });
      } catch {
        return d;
      }
    };

    const formattedStart = formatDate(startDate);
    const formattedEnd = formatDate(endDate);
    const dateRange = startDate === endDate ? formattedStart : `du ${formattedStart} au ${formattedEnd}`;

    const emailPayload = {
      alertType: 'stage_certificate',
      subject: `[TKD365] 🎓 Attestation de participation — ${stageTitle}`,
      title: 'Attestation de Participation — Stage Technique',
      body: `Félicitations ${participantName} ! Vous avez complété le stage "${stageTitle}". Votre attestation officielle est disponible ci-dessous.`,
      details: {
        'Participant(e)': participantName,
        'Stage': stageTitle,
        'Type': stageType,
        'Niveau': stageLevel,
        'Dates': dateRange,
        'Lieu': location,
        'Formateur': instructor,
        ...(clubName ? { 'Club': clubName } : {}),
        ...(certificationLevel ? { 'Certification': certificationLevel } : {}),
        'N° Attestation': certificateNumber,
      },
      recipientEmail: participantEmail,
      recipientName: participantName,
      ctaLabel: 'Accéder à mon espace',
      ctaUrl: `${siteUrl}/sign-up-login-screen`,
      // Certificate-specific fields passed through
      certificateHtml: buildCertificateHtml({
        participantName,
        clubName,
        instructor,
        stageTitle,
        stageType,
        stageLevel,
        dateRange,
        location,
        certificationLevel,
        certificateNumber,
      }),
    };

    const { error } = await supabase.functions.invoke('send-email-alert', {
      body: emailPayload,
    });

    if (error) {
      // Update certificate status to failed
      if (certificateId) {
        await supabase
          .from('stage_certificates')
          .update({ status: 'failed' })
          .eq('id', certificateId);
      }
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    // Update certificate status to sent
    if (certificateId) {
      await supabase
        .from('stage_certificates')
        .update({ status: 'sent', sent_at: new Date().toISOString() })
        .eq('id', certificateId);
    }

    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

interface CertificateParams {
  participantName: string;
  clubName?: string;
  instructor: string;
  stageTitle: string;
  stageType: string;
  stageLevel: string;
  dateRange: string;
  location: string;
  certificationLevel?: string;
  certificateNumber: string;
}

function buildCertificateHtml(p: CertificateParams): string {
  const year = new Date().getFullYear();
  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Attestation — ${p.stageTitle}</title>
</head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:Georgia,serif">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:32px 16px">
    <tr><td align="center">
      <table width="680" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:4px;overflow:hidden;box-shadow:0 4px 32px rgba(0,0,0,0.12);border:3px solid #1e3a5f">

        <!-- Outer border decoration -->
        <tr>
          <td style="background:linear-gradient(135deg,#1e3a5f 0%,#2d5a8e 100%);padding:6px;text-align:center">
            <table width="100%" cellpadding="0" cellspacing="0" style="border:2px solid rgba(255,255,255,0.3);border-radius:2px">
              <tr><td style="padding:2px"></td></tr>
            </table>
          </td>
        </tr>

        <!-- Header -->
        <tr>
          <td style="background:linear-gradient(135deg,#1e3a5f 0%,#2d5a8e 100%);padding:32px 40px 24px;text-align:center">
            <p style="margin:0;font-size:28px;font-weight:900;color:#ffffff;letter-spacing:2px;font-family:Arial,sans-serif">🥋 TKD365</p>
            <p style="margin:4px 0 0;font-size:11px;color:#93c5fd;letter-spacing:3px;font-family:Arial,sans-serif;text-transform:uppercase">Fédération Tunisienne de Taekwondo</p>
            <div style="margin:16px auto 0;width:60px;height:2px;background:linear-gradient(90deg,transparent,#f97316,transparent)"></div>
          </td>
        </tr>

        <!-- Certificate title -->
        <tr>
          <td style="padding:32px 40px 8px;text-align:center;background:#fafafa">
            <p style="margin:0;font-size:11px;color:#94a3b8;letter-spacing:4px;text-transform:uppercase;font-family:Arial,sans-serif">Attestation Officielle</p>
            <h1 style="margin:8px 0 0;font-size:30px;font-weight:400;color:#1e3a5f;letter-spacing:1px;font-family:Georgia,serif">de Participation</h1>
            <div style="margin:12px auto;width:80px;height:1px;background:#e2e8f0"></div>
          </td>
        </tr>

        <!-- Certify text -->
        <tr>
          <td style="padding:8px 60px 0;text-align:center;background:#fafafa">
            <p style="margin:0;font-size:13px;color:#64748b;font-family:Arial,sans-serif;line-height:1.8">La Fédération Tunisienne de Taekwondo certifie que</p>
          </td>
        </tr>

        <!-- Participant name -->
        <tr>
          <td style="padding:16px 40px;text-align:center;background:#fafafa">
            <div style="border-bottom:2px solid #1e3a5f;border-top:2px solid #1e3a5f;padding:16px 32px;display:inline-block;margin:0 auto">
              <p style="margin:0;font-size:32px;font-weight:700;color:#1e3a5f;font-family:Georgia,serif;letter-spacing:1px">${p.participantName}</p>
              ${p.clubName ? `<p style="margin:4px 0 0;font-size:13px;color:#64748b;font-family:Arial,sans-serif">${p.clubName}</p>` : ''}
            </div>
          </td>
        </tr>

        <!-- Participation text -->
        <tr>
          <td style="padding:8px 60px 0;text-align:center;background:#fafafa">
            <p style="margin:0;font-size:13px;color:#64748b;font-family:Arial,sans-serif;line-height:1.8">a participé et complété avec succès le stage technique</p>
          </td>
        </tr>

        <!-- Stage title -->
        <tr>
          <td style="padding:16px 40px 24px;text-align:center;background:#fafafa">
            <div style="background:linear-gradient(135deg,#eff6ff,#dbeafe);border:1px solid #bfdbfe;border-radius:8px;padding:20px 32px">
              <p style="margin:0;font-size:22px;font-weight:700;color:#1e40af;font-family:Georgia,serif">${p.stageTitle}</p>
              <p style="margin:6px 0 0;font-size:12px;color:#3b82f6;font-family:Arial,sans-serif;letter-spacing:1px">${p.stageType} — Niveau ${p.stageLevel}</p>
            </div>
          </td>
        </tr>

        <!-- Details grid -->
        <tr>
          <td style="padding:0 40px 24px;background:#fafafa">
            <table width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e2e8f0;border-radius:8px;overflow:hidden">
              <tr style="background:#f8fafc">
                <td style="padding:12px 20px;border-right:1px solid #e2e8f0;border-bottom:1px solid #e2e8f0;width:50%">
                  <p style="margin:0;font-size:10px;color:#94a3b8;text-transform:uppercase;letter-spacing:1px;font-family:Arial,sans-serif">📅 Dates</p>
                  <p style="margin:4px 0 0;font-size:13px;color:#1e3a5f;font-weight:600;font-family:Arial,sans-serif">${p.dateRange}</p>
                </td>
                <td style="padding:12px 20px;border-bottom:1px solid #e2e8f0">
                  <p style="margin:0;font-size:10px;color:#94a3b8;text-transform:uppercase;letter-spacing:1px;font-family:Arial,sans-serif">📍 Lieu</p>
                  <p style="margin:4px 0 0;font-size:13px;color:#1e3a5f;font-weight:600;font-family:Arial,sans-serif">${p.location}</p>
                </td>
              </tr>
              <tr style="background:#ffffff">
                <td style="padding:12px 20px;border-right:1px solid #e2e8f0">
                  <p style="margin:0;font-size:10px;color:#94a3b8;text-transform:uppercase;letter-spacing:1px;font-family:Arial,sans-serif">👨‍🏫 Formateur</p>
                  <p style="margin:4px 0 0;font-size:13px;color:#1e3a5f;font-weight:600;font-family:Arial,sans-serif">${p.instructor}</p>
                </td>
                <td style="padding:12px 20px">
                  <p style="margin:0;font-size:10px;color:#94a3b8;text-transform:uppercase;letter-spacing:1px;font-family:Arial,sans-serif">🏅 Certification</p>
                  <p style="margin:4px 0 0;font-size:13px;color:#1e3a5f;font-weight:600;font-family:Arial,sans-serif">${p.certificationLevel || 'Participation'}</p>
                </td>
              </tr>
            </table>
          </td>
        </tr>

        <!-- Federation seal area -->
        <tr>
          <td style="padding:16px 40px 32px;text-align:center;background:#fafafa">
            <table width="100%" cellpadding="0" cellspacing="0">
              <tr>
                <td style="text-align:left;width:33%">
                  <div style="border-top:1px solid #94a3b8;padding-top:8px;width:140px">
                    <p style="margin:0;font-size:10px;color:#64748b;font-family:Arial,sans-serif">Le Formateur</p>
                    <p style="margin:4px 0 0;font-size:12px;color:#1e3a5f;font-weight:600;font-family:Arial,sans-serif">${p.instructor}</p>
                  </div>
                </td>
                <td style="text-align:center;width:33%">
                  <div style="display:inline-block;width:80px;height:80px;border-radius:50%;border:3px solid #1e3a5f;background:linear-gradient(135deg,#eff6ff,#dbeafe);display:flex;align-items:center;justify-content:center;margin:0 auto">
                    <div style="text-align:center;padding:8px">
                      <p style="margin:0;font-size:20px">🥋</p>
                      <p style="margin:2px 0 0;font-size:7px;color:#1e3a5f;font-weight:700;letter-spacing:0.5px;font-family:Arial,sans-serif">FTT</p>
                    </div>
                  </div>
                  <p style="margin:6px 0 0;font-size:9px;color:#94a3b8;font-family:Arial,sans-serif">Sceau Fédéral</p>
                </td>
                <td style="text-align:right;width:33%">
                  <div style="border-top:1px solid #94a3b8;padding-top:8px;width:140px;margin-left:auto">
                    <p style="margin:0;font-size:10px;color:#64748b;font-family:Arial,sans-serif">Le Président</p>
                    <p style="margin:4px 0 0;font-size:12px;color:#1e3a5f;font-weight:600;font-family:Arial,sans-serif">Fédération Tunisienne</p>
                  </div>
                </td>
              </tr>
            </table>
          </td>
        </tr>

        <!-- Certificate number footer -->
        <tr>
          <td style="background:linear-gradient(135deg,#1e3a5f 0%,#2d5a8e 100%);padding:14px 40px;text-align:center">
            <p style="margin:0;font-size:10px;color:#93c5fd;font-family:Arial,sans-serif;letter-spacing:2px">N° ATTESTATION : ${p.certificateNumber}</p>
            <p style="margin:4px 0 0;font-size:10px;color:#64748b;font-family:Arial,sans-serif">© ${year} TKD365 — tkd365.pro — Document officiel généré automatiquement</p>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}
