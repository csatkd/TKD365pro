// @ts-nocheck -- ported as-is from the original Next.js app (which built with ignoreBuildErrors)
import { getSiteUrl } from '../../../requestContext';
import { NextRequest, NextResponse } from '../../../next-server';
import { createClient } from '../../../supabaseServer';

const RESEND_API_KEY = process.env.RESEND_API_KEY ?? '';
const FROM_EMAIL = process.env.FROM_EMAIL ?? 'onboarding@resend.dev';
const SITE_URL = getSiteUrl() ?? 'https://tkdplatfor6426.builtwithrocket.new';

/**
 * POST /api/email/competition-certificates
 *
 * Auto-generates athlete competition result certificates and queues them
 * for email delivery via Resend. Called on results publication gate approval.
 *
 * Body: {
 *   competitionId: string;
 *   competitionName: string;
 *   competitionDate?: string;
 *   competitionCity?: string;
 *   approvedBy?: string;
 *   athletes: Array<{
 *     athleteName: string;
 *     athleteEmail?: string;
 *     athleteClub?: string;
 *     categoryName: string;
 *     eventType: string;
 *     medal: 'gold' | 'silver' | 'bronze' | null;
 *     finalRank: number;
 *     totalScore?: number | null;
 *   }>
 * }
 */

// ─── Medal config ─────────────────────────────────────────────────────────────

const MEDAL_LABELS: Record<string, { label: string; emoji: string; color: string; bg: string }> = {
  gold:   { label: 'Médaille d\'Or',     emoji: '🥇', color: '#b45309', bg: '#fef9c3' },
  silver: { label: 'Médaille d\'Argent', emoji: '🥈', color: '#475569', bg: '#f1f5f9' },
  bronze: { label: 'Médaille de Bronze', emoji: '🥉', color: '#c2410c', bg: '#fff7ed' },
};

// ─── Certificate HTML builder ─────────────────────────────────────────────────

function buildCertificateHtml(params: {
  athleteName: string;
  athleteClub: string;
  categoryName: string;
  eventType: string;
  medal: string | null;
  finalRank: number;
  totalScore?: number | null;
  competitionName: string;
  competitionDate: string;
  competitionCity: string;
}): string {
  const {
    athleteName, athleteClub, categoryName, eventType,
    medal, finalRank, totalScore,
    competitionName, competitionDate, competitionCity,
  } = params;

  const year = new Date().getFullYear();
  const formattedDate = competitionDate
    ? new Date(competitionDate).toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })
    : new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });

  const medalCfg = medal ? MEDAL_LABELS[medal] : null;

  const rankOrdinal = finalRank === 1 ? '1ère' : `${finalRank}ème`;

  const headerBg = medal === 'gold' ?'linear-gradient(135deg,#92400e 0%,#b45309 100%)'
    : medal === 'silver' ?'linear-gradient(135deg,#334155 0%,#475569 100%)'
    : medal === 'bronze' ?'linear-gradient(135deg,#9a3412 0%,#c2410c 100%)' :'linear-gradient(135deg,#1e3a5f 0%,#2d5a8e 100%)';

  const medalSection = medalCfg
    ? `<tr>
        <td style="padding:20px 32px;text-align:center;background:${medalCfg.bg};border-bottom:3px solid ${medalCfg.color}">
          <div style="font-size:56px;margin-bottom:8px">${medalCfg.emoji}</div>
          <h2 style="margin:0;font-size:22px;font-weight:900;color:${medalCfg.color}">${medalCfg.label}</h2>
          <p style="margin:6px 0 0;font-size:13px;color:${medalCfg.color};font-weight:600">${rankOrdinal} place — ${categoryName}</p>
        </td>
      </tr>`
    : `<tr>
        <td style="padding:16px 32px;text-align:center;background:#f8fafc;border-bottom:2px solid #e2e8f0">
          <p style="margin:0;font-size:16px;font-weight:700;color:#374151">${rankOrdinal} place — ${categoryName}</p>
        </td>
      </tr>`;

  const scoreRow = totalScore != null
    ? `<tr><td style="padding:7px 14px;font-size:12px;color:#64748b;font-weight:600;width:45%">Score total</td><td style="padding:7px 14px;font-size:13px;color:#1e3a5f;font-weight:700;font-family:monospace">${totalScore.toFixed(2)}</td></tr>`
    : '';

  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Certificat de Résultat — TKD365</title>
</head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:Arial,sans-serif">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:24px 16px">
    <tr><td align="center">
      <table width="620" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.10)">

        <!-- Header -->
        <tr>
          <td style="background:${headerBg};padding:28px 32px;text-align:center">
            <p style="margin:0;font-size:26px;font-weight:900;color:#ffffff;letter-spacing:-0.5px">🥋 TKD365</p>
            <p style="margin:4px 0 0;font-size:11px;color:rgba(255,255,255,0.75);letter-spacing:1.5px;text-transform:uppercase">Fédération Tunisienne de Taekwondo</p>
          </td>
        </tr>

        <!-- Medal / Rank banner -->
        ${medalSection}

        <!-- Certificate body -->
        <tr>
          <td style="padding:28px 32px 0">
            <div style="border:2px solid #1e3a5f;border-radius:14px;overflow:hidden">
              <div style="background:#1e3a5f;padding:12px 20px">
                <span style="color:#ffffff;font-size:14px;font-weight:700;letter-spacing:0.5px">🏆 CERTIFICAT OFFICIEL DE RÉSULTAT</span>
              </div>
              <div style="padding:20px;background:#fafbff;text-align:center">
                <p style="margin:0;font-size:11px;color:#64748b;font-weight:600;text-transform:uppercase;letter-spacing:1px">Certifie que</p>
                <p style="margin:8px 0;font-size:22px;font-weight:900;color:#1e3a5f">${athleteName}</p>
                <p style="margin:0;font-size:12px;color:#64748b">a participé et obtenu le classement suivant lors de la compétition officielle</p>
                <p style="margin:10px 0 0;font-size:15px;font-weight:800;color:#374151">${competitionName}</p>
              </div>
              <div style="padding:0 20px 20px;background:#fafbff">
                <table width="100%" cellpadding="0" cellspacing="0" style="background:#f8fafc;border-radius:10px;overflow:hidden;border:1px solid #e2e8f0">
                  <tr><td style="padding:7px 14px;font-size:12px;color:#64748b;font-weight:600;width:45%">Discipline</td><td style="padding:7px 14px;font-size:13px;color:#1e3a5f;font-weight:700">${eventType}</td></tr>
                  <tr style="background:#ffffff"><td style="padding:7px 14px;font-size:12px;color:#64748b;font-weight:600">Catégorie</td><td style="padding:7px 14px;font-size:13px;color:#1e3a5f;font-weight:700">${categoryName}</td></tr>
                  <tr><td style="padding:7px 14px;font-size:12px;color:#64748b;font-weight:600">Classement</td><td style="padding:7px 14px;font-size:13px;color:#1e3a5f;font-weight:700">${rankOrdinal} place</td></tr>
                  ${medalCfg ? `<tr style="background:#ffffff"><td style="padding:7px 14px;font-size:12px;color:#64748b;font-weight:600">Distinction</td><td style="padding:7px 14px;font-size:13px;font-weight:800;color:${medalCfg.color}">${medalCfg.emoji} ${medalCfg.label}</td></tr>` : ''}
                  ${scoreRow}
                  <tr style="background:#ffffff"><td style="padding:7px 14px;font-size:12px;color:#64748b;font-weight:600">Club</td><td style="padding:7px 14px;font-size:13px;color:#1e3a5f;font-weight:700">${athleteClub || '—'}</td></tr>
                  <tr><td style="padding:7px 14px;font-size:12px;color:#64748b;font-weight:600">Date</td><td style="padding:7px 14px;font-size:13px;color:#1e3a5f;font-weight:700">${formattedDate}</td></tr>
                  <tr style="background:#ffffff"><td style="padding:7px 14px;font-size:12px;color:#64748b;font-weight:600">Lieu</td><td style="padding:7px 14px;font-size:13px;color:#1e3a5f;font-weight:700">${competitionCity || '—'}</td></tr>
                </table>
                <div style="margin-top:16px;padding:12px 16px;background:#f0fdf4;border:1px dashed #86efac;border-radius:10px;text-align:center">
                  <p style="margin:0;font-size:11px;color:#166534;font-weight:700;text-transform:uppercase;letter-spacing:1px">🏛️ Résultats officiellement publiés — TKD365</p>
                  <p style="margin:4px 0 0;font-size:10px;color:#15803d">Certifié conforme par le Directeur de Compétition · ${year}</p>
                </div>
              </div>
            </div>
          </td>
        </tr>

        <!-- CTA -->
        <tr>
          <td style="padding:24px 32px;text-align:center">
            <a href="${SITE_URL}/athlete-competition-hub"
               style="display:inline-block;background:linear-gradient(135deg,#1e3a5f,#2d5a8e);color:#ffffff;padding:13px 32px;border-radius:10px;font-size:14px;font-weight:700;text-decoration:none">
              🏠 Accéder à mon espace compétition
            </a>
          </td>
        </tr>

        <!-- Footer -->
        <tr>
          <td style="padding:16px 32px;border-top:1px solid #e2e8f0;text-align:center;background:#f8fafc">
            <p style="margin:0;font-size:11px;color:#94a3b8">Cet email a été envoyé automatiquement par TKD365 Platform.</p>
            <p style="margin:4px 0 0;font-size:11px;color:#94a3b8">© ${year} Fédération Tunisienne de Taekwondo — <a href="${SITE_URL}" style="color:#3b82f6;text-decoration:none">tkd365.pro</a></p>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

// ─── Route handler ────────────────────────────────────────────────────────────

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      competitionId,
      competitionName,
      competitionDate,
      competitionCity,
      approvedBy,
      athletes,
    } = body as {
      competitionId: string;
      competitionName: string;
      competitionDate?: string;
      competitionCity?: string;
      approvedBy?: string;
      athletes: Array<{
        athleteName: string;
        athleteEmail?: string;
        athleteClub?: string;
        categoryName: string;
        eventType: string;
        medal: 'gold' | 'silver' | 'bronze' | null;
        finalRank: number;
        totalScore?: number | null;
      }>;
    };

    if (!competitionId || !competitionName || !athletes?.length) {
      return NextResponse.json(
        { success: false, error: 'competitionId, competitionName, and athletes are required' },
        { status: 400 }
      );
    }

    if (!RESEND_API_KEY || RESEND_API_KEY === 'your-resend-api-key-here') {
      return NextResponse.json(
        { success: false, error: 'RESEND_API_KEY is not configured' },
        { status: 503 }
      );
    }

    const supabase = await createClient();

    const deliveryResults: Array<{
      athleteName: string;
      status: 'sent' | 'failed' | 'skipped';
      resendEmailId?: string;
      error?: string;
    }> = [];

    // Process each athlete
    for (const athlete of athletes) {
      const logBase = {
        competition_id: competitionId,
        competition_name: competitionName,
        athlete_name: athlete.athleteName,
        athlete_email: athlete.athleteEmail ?? null,
        athlete_club: athlete.athleteClub ?? null,
        category_name: athlete.categoryName,
        event_type: athlete.eventType,
        medal: athlete.medal ?? null,
        final_rank: athlete.finalRank,
        certificate_type: 'competition_result',
        approved_by: approvedBy ?? 'Directeur',
        queued_at: new Date().toISOString(),
      };

      // Skip athletes without email
      if (!athlete.athleteEmail) {
        await supabase
          .from('competition_certificate_delivery_log')
          .insert({
            ...logBase,
            email_status: 'skipped',
            error_message: 'No email address on file',
          });
        deliveryResults.push({ athleteName: athlete.athleteName, status: 'skipped' });
        continue;
      }

      const html = buildCertificateHtml({
        athleteName: athlete.athleteName,
        athleteClub: athlete.athleteClub ?? '',
        categoryName: athlete.categoryName,
        eventType: athlete.eventType,
        medal: athlete.medal,
        finalRank: athlete.finalRank,
        totalScore: athlete.totalScore,
        competitionName,
        competitionDate: competitionDate ?? '',
        competitionCity: competitionCity ?? '',
      });

      const medalLabel = athlete.medal ? ` — ${MEDAL_LABELS[athlete.medal]?.label ?? athlete.medal}` : '';
      const subject = `🏆 Certificat officiel — ${competitionName} · ${athlete.categoryName}${medalLabel} | TKD365`;

      try {
        const resendRes = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${RESEND_API_KEY}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: `TKD365 <${FROM_EMAIL}>`,
            to: [athlete.athleteEmail],
            subject,
            html,
          }),
        });

        const resendData = await resendRes.json();

        if (!resendRes.ok) {
          throw new Error(resendData?.message ?? 'Resend API error');
        }

        // Log successful delivery
        await supabase
          .from('competition_certificate_delivery_log')
          .insert({
            ...logBase,
            email_status: 'sent',
            resend_email_id: resendData.id ?? null,
            sent_at: new Date().toISOString(),
          });

        deliveryResults.push({
          athleteName: athlete.athleteName,
          status: 'sent',
          resendEmailId: resendData.id,
        });
      } catch (sendErr: unknown) {
        const errMsg = sendErr instanceof Error ? sendErr.message : 'Send error';

        // Log failed delivery
        await supabase
          .from('competition_certificate_delivery_log')
          .insert({
            ...logBase,
            email_status: 'failed',
            error_message: errMsg,
          });

        deliveryResults.push({
          athleteName: athlete.athleteName,
          status: 'failed',
          error: errMsg,
        });
      }
    }

    const sent = deliveryResults.filter(r => r.status === 'sent').length;
    const failed = deliveryResults.filter(r => r.status === 'failed').length;
    const skipped = deliveryResults.filter(r => r.status === 'skipped').length;

    return NextResponse.json({
      success: true,
      sent,
      failed,
      skipped,
      total: athletes.length,
      results: deliveryResults,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
