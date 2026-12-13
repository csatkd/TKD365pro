// @ts-nocheck -- ported as-is from the original Next.js app (which built with ignoreBuildErrors)
import { getSiteUrl } from '../../../requestContext';
import { NextRequest, NextResponse } from '../../../next-server';

const RESEND_API_KEY = process.env.RESEND_API_KEY ?? '';
const FROM_EMAIL = process.env.FROM_EMAIL ?? 'onboarding@resend.dev';
const SITE_URL = getSiteUrl() ?? 'https://tkdplatfor6426.builtwithrocket.new';

// POST /api/email/athlete-approval
// Body: {
//   athleteName, athleteEmail, status: 'approved'|'rejected',
//   discipline, category?, competitionName?, clubName?,
//   rejectionReason?, adminNotes?,
//   missingDocs?: string[],   // e.g. ['Licence fédérale', 'Certificat médical']
//   reviewedBy?
// }
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      athleteName,
      athleteEmail,
      status,
      discipline,
      category,
      competitionName,
      clubName,
      rejectionReason,
      adminNotes,
      missingDocs,
      reviewedBy,
    } = body;

    if (!athleteName || !athleteEmail || !status || !discipline) {
      return NextResponse.json(
        { success: false, error: 'athleteName, athleteEmail, status, and discipline are required' },
        { status: 400 }
      );
    }

    if (!['approved', 'rejected'].includes(status)) {
      return NextResponse.json(
        { success: false, error: 'status must be "approved" or "rejected"' },
        { status: 400 }
      );
    }

    if (!RESEND_API_KEY || RESEND_API_KEY === 'your-resend-api-key-here') {
      return NextResponse.json(
        { success: false, error: 'RESEND_API_KEY is not configured' },
        { status: 500 }
      );
    }

    const isApproved = status === 'approved';

    const subject = isApproved
      ? `✅ Inscription approuvée — ${competitionName ?? discipline} | TKD365`
      : `❌ Inscription non retenue — ${competitionName ?? discipline} | TKD365`;

    const html = isApproved
      ? buildApprovedEmail({ athleteName, discipline, category, competitionName, clubName, reviewedBy })
      : buildRejectedEmail({ athleteName, discipline, category, competitionName, clubName, rejectionReason, adminNotes, missingDocs, reviewedBy });

    const resendPayload = {
      from: `TKD365 <${FROM_EMAIL}>`,
      to: [athleteEmail],
      subject,
      html,
    };

    const resendRes = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(resendPayload),
    });

    const resendData = await resendRes.json();

    if (!resendRes.ok) {
      return NextResponse.json(
        { success: false, error: resendData?.message ?? 'Resend API error' },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true, data: resendData });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

// ─── Approved Email ───────────────────────────────────────────────────────────

function buildApprovedEmail(opts: {
  athleteName: string;
  discipline: string;
  category?: string;
  competitionName?: string;
  clubName?: string;
  reviewedBy?: string;
}): string {
  const { athleteName, discipline, category, competitionName, clubName, reviewedBy } = opts;

  const detailRows = [
    competitionName ? `<tr><td style="padding:7px 14px;font-size:12px;color:#64748b;font-weight:600;width:40%">Compétition</td><td style="padding:7px 14px;font-size:12px;color:#1e3a5f;font-weight:500">${competitionName}</td></tr>` : '',
    `<tr><td style="padding:7px 14px;font-size:12px;color:#64748b;font-weight:600;width:40%">Discipline</td><td style="padding:7px 14px;font-size:12px;color:#1e3a5f;font-weight:500">${discipline}</td></tr>`,
    category ? `<tr><td style="padding:7px 14px;font-size:12px;color:#64748b;font-weight:600;width:40%">Catégorie</td><td style="padding:7px 14px;font-size:12px;color:#1e3a5f;font-weight:500">${category}</td></tr>` : '',
    clubName ? `<tr><td style="padding:7px 14px;font-size:12px;color:#64748b;font-weight:600;width:40%">Club</td><td style="padding:7px 14px;font-size:12px;color:#1e3a5f;font-weight:500">${clubName}</td></tr>` : '',
    `<tr><td style="padding:7px 14px;font-size:12px;color:#64748b;font-weight:600;width:40%">Décision</td><td style="padding:7px 14px;font-size:12px;color:#16a34a;font-weight:700">✅ Approuvé</td></tr>`,
    reviewedBy ? `<tr><td style="padding:7px 14px;font-size:12px;color:#64748b;font-weight:600;width:40%">Traité par</td><td style="padding:7px 14px;font-size:12px;color:#1e3a5f;font-weight:500">${reviewedBy}</td></tr>` : '',
  ].filter(Boolean).join('');

  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Inscription approuvée — TKD365</title>
</head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:Arial,sans-serif">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:32px 16px">
    <tr><td align="center">
      <table width="600" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.08)">

        <!-- Header -->
        <tr>
          <td style="background:linear-gradient(135deg,#1e3a5f 0%,#2d5a8e 100%);padding:28px 32px;text-align:center">
            <p style="margin:0;font-size:24px;font-weight:800;color:#ffffff;letter-spacing:-0.5px">🥋 TKD365</p>
            <p style="margin:4px 0 0;font-size:12px;color:#93c5fd;letter-spacing:0.5px">FÉDÉRATION TUNISIENNE DE TAEKWONDO</p>
          </td>
        </tr>

        <!-- Success banner -->
        <tr>
          <td style="background:linear-gradient(135deg,#f0fdf4,#dcfce7);padding:28px 32px;text-align:center;border-bottom:3px solid #86efac">
            <div style="font-size:52px;margin-bottom:8px">✅</div>
            <h1 style="margin:0;font-size:22px;font-weight:800;color:#15803d">Inscription Approuvée !</h1>
            <p style="margin:8px 0 0;font-size:14px;color:#166534;line-height:1.6">
              Félicitations <strong>${athleteName}</strong> ! Votre inscription a été examinée et approuvée par l'administration fédérale.
            </p>
          </td>
        </tr>

        <!-- Status badge -->
        <tr>
          <td style="padding:24px 32px 0;text-align:center">
            <span style="display:inline-block;background:#dcfce7;color:#15803d;border:1px solid #86efac;border-radius:999px;padding:8px 24px;font-size:13px;font-weight:700">
              ✅ Statut : APPROUVÉ
            </span>
          </td>
        </tr>

        <!-- Details table -->
        <tr>
          <td style="padding:20px 32px">
            <p style="margin:0 0 10px;font-size:13px;font-weight:700;color:#374151">📋 Détails de votre inscription</p>
            <table width="100%" cellpadding="0" cellspacing="0" style="background:#f8fafc;border-radius:12px;overflow:hidden;border:1px solid #e2e8f0">
              ${detailRows}
            </table>
          </td>
        </tr>

        <!-- Next steps -->
        <tr>
          <td style="padding:0 32px 24px">
            <div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:12px;padding:16px">
              <p style="margin:0 0 12px;font-size:13px;font-weight:700;color:#1d4ed8">📌 Prochaines étapes</p>
              <ul style="margin:0;padding-left:18px">
                <li style="font-size:12px;color:#374151;margin-bottom:8px;line-height:1.6">🏆 Préparez-vous pour la compétition — consultez le calendrier et les horaires sur la plateforme</li>
                <li style="font-size:12px;color:#374151;margin-bottom:8px;line-height:1.6">📋 Vérifiez les informations de votre catégorie et les règles de la discipline</li>
                <li style="font-size:12px;color:#374151;margin-bottom:8px;line-height:1.6">⚖️ Préparez-vous pour la pesée officielle le jour de la compétition</li>
                <li style="font-size:12px;color:#374151;line-height:1.6">📧 Vous recevrez des rappels et informations complémentaires par email</li>
              </ul>
            </div>
          </td>
        </tr>

        <!-- CTA -->
        <tr>
          <td style="padding:0 32px 28px;text-align:center">
            <a href="${SITE_URL}/athlete-competition-hub"
               style="display:inline-block;background:linear-gradient(135deg,#16a34a,#15803d);color:#ffffff;padding:14px 36px;border-radius:12px;font-size:14px;font-weight:700;text-decoration:none;box-shadow:0 4px 12px rgba(22,163,74,0.35)">
              Accéder à mon espace compétition
            </a>
          </td>
        </tr>

        <!-- Footer -->
        <tr>
          <td style="padding:20px 32px;border-top:1px solid #e2e8f0;text-align:center;background:#f8fafc">
            <p style="margin:0;font-size:11px;color:#94a3b8">Cet email a été envoyé automatiquement par TKD365 Platform.</p>
            <p style="margin:4px 0 0;font-size:11px;color:#94a3b8">© 2026 Fédération Tunisienne de Taekwondo — <a href="${SITE_URL}" style="color:#3b82f6;text-decoration:none">TKD365</a></p>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

// ─── Rejected Email ───────────────────────────────────────────────────────────

function buildRejectedEmail(opts: {
  athleteName: string;
  discipline: string;
  category?: string;
  competitionName?: string;
  clubName?: string;
  rejectionReason?: string;
  adminNotes?: string;
  missingDocs?: string[];
  reviewedBy?: string;
}): string {
  const { athleteName, discipline, category, competitionName, clubName, rejectionReason, adminNotes, missingDocs, reviewedBy } = opts;

  const detailRows = [
    competitionName ? `<tr><td style="padding:7px 14px;font-size:12px;color:#64748b;font-weight:600;width:40%">Compétition</td><td style="padding:7px 14px;font-size:12px;color:#1e3a5f;font-weight:500">${competitionName}</td></tr>` : '',
    `<tr><td style="padding:7px 14px;font-size:12px;color:#64748b;font-weight:600;width:40%">Discipline</td><td style="padding:7px 14px;font-size:12px;color:#1e3a5f;font-weight:500">${discipline}</td></tr>`,
    category ? `<tr><td style="padding:7px 14px;font-size:12px;color:#64748b;font-weight:600;width:40%">Catégorie</td><td style="padding:7px 14px;font-size:12px;color:#1e3a5f;font-weight:500">${category}</td></tr>` : '',
    clubName ? `<tr><td style="padding:7px 14px;font-size:12px;color:#64748b;font-weight:600;width:40%">Club</td><td style="padding:7px 14px;font-size:12px;color:#1e3a5f;font-weight:500">${clubName}</td></tr>` : '',
    `<tr><td style="padding:7px 14px;font-size:12px;color:#64748b;font-weight:600;width:40%">Décision</td><td style="padding:7px 14px;font-size:12px;color:#dc2626;font-weight:700">❌ Non retenu</td></tr>`,
    reviewedBy ? `<tr><td style="padding:7px 14px;font-size:12px;color:#64748b;font-weight:600;width:40%">Traité par</td><td style="padding:7px 14px;font-size:12px;color:#1e3a5f;font-weight:500">${reviewedBy}</td></tr>` : '',
  ].filter(Boolean).join('');

  const missingDocsHtml = missingDocs && missingDocs.length > 0
    ? `<div style="background:#fef2f2;border:1px solid #fecaca;border-radius:12px;padding:16px;margin-bottom:16px">
        <p style="margin:0 0 10px;font-size:13px;font-weight:700;color:#dc2626">📄 Documents manquants ou non conformes</p>
        <ul style="margin:0;padding-left:18px">
          ${missingDocs.map(doc => `<li style="font-size:12px;color:#991b1b;margin-bottom:6px;line-height:1.5">❌ ${doc}</li>`).join('')}
        </ul>
      </div>`
    : '';

  const rejectionReasonHtml = rejectionReason
    ? `<div style="background:#fff7ed;border:1px solid #fed7aa;border-radius:12px;padding:16px;margin-bottom:16px">
        <p style="margin:0 0 8px;font-size:13px;font-weight:700;color:#c2410c">⚠️ Motif de rejet</p>
        <p style="margin:0;font-size:13px;color:#9a3412;line-height:1.6">${rejectionReason}</p>
      </div>`
    : '';

  const adminNotesHtml = adminNotes
    ? `<div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:14px 16px;margin-bottom:16px">
        <p style="margin:0 0 6px;font-size:12px;font-weight:700;color:#374151">📝 Notes complémentaires</p>
        <p style="margin:0;font-size:12px;color:#64748b;line-height:1.6">${adminNotes}</p>
      </div>`
    : '';

  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Inscription non retenue — TKD365</title>
</head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:Arial,sans-serif">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:32px 16px">
    <tr><td align="center">
      <table width="600" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.08)">

        <!-- Header -->
        <tr>
          <td style="background:linear-gradient(135deg,#1e3a5f 0%,#2d5a8e 100%);padding:28px 32px;text-align:center">
            <p style="margin:0;font-size:24px;font-weight:800;color:#ffffff;letter-spacing:-0.5px">🥋 TKD365</p>
            <p style="margin:4px 0 0;font-size:12px;color:#93c5fd;letter-spacing:0.5px">FÉDÉRATION TUNISIENNE DE TAEKWONDO</p>
          </td>
        </tr>

        <!-- Rejection banner -->
        <tr>
          <td style="background:linear-gradient(135deg,#fef2f2,#fee2e2);padding:28px 32px;text-align:center;border-bottom:3px solid #fca5a5">
            <div style="font-size:52px;margin-bottom:8px">❌</div>
            <h1 style="margin:0;font-size:22px;font-weight:800;color:#dc2626">Inscription Non Retenue</h1>
            <p style="margin:8px 0 0;font-size:14px;color:#991b1b;line-height:1.6">
              Bonjour <strong>${athleteName}</strong>, votre demande d'inscription a été examinée mais n'a pas pu être retenue en l'état.
            </p>
          </td>
        </tr>

        <!-- Status badge -->
        <tr>
          <td style="padding:24px 32px 0;text-align:center">
            <span style="display:inline-block;background:#fee2e2;color:#dc2626;border:1px solid #fca5a5;border-radius:999px;padding:8px 24px;font-size:13px;font-weight:700">
              ❌ Statut : NON RETENU
            </span>
          </td>
        </tr>

        <!-- Details table -->
        <tr>
          <td style="padding:20px 32px 16px">
            <p style="margin:0 0 10px;font-size:13px;font-weight:700;color:#374151">📋 Détails de votre inscription</p>
            <table width="100%" cellpadding="0" cellspacing="0" style="background:#f8fafc;border-radius:12px;overflow:hidden;border:1px solid #e2e8f0">
              ${detailRows}
            </table>
          </td>
        </tr>

        <!-- Rejection reason / missing docs / notes -->
        <tr>
          <td style="padding:0 32px 8px">
            ${rejectionReasonHtml}
            ${missingDocsHtml}
            ${adminNotesHtml}
          </td>
        </tr>

        <!-- Next steps -->
        <tr>
          <td style="padding:0 32px 24px">
            <div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:12px;padding:16px">
              <p style="margin:0 0 12px;font-size:13px;font-weight:700;color:#1d4ed8">📌 Prochaines étapes pour régulariser votre dossier</p>
              <ul style="margin:0;padding-left:18px">
                <li style="font-size:12px;color:#374151;margin-bottom:8px;line-height:1.6">📄 Rassemblez les documents manquants ou mettez-les à jour selon les exigences fédérales</li>
                <li style="font-size:12px;color:#374151;margin-bottom:8px;line-height:1.6">🔄 Soumettez une nouvelle demande d'inscription avec les documents conformes</li>
                <li style="font-size:12px;color:#374151;margin-bottom:8px;line-height:1.6">📞 Contactez votre club ou la fédération pour toute question sur les documents requis</li>
                <li style="font-size:12px;color:#374151;line-height:1.6">⏰ Vérifiez les délais d'inscription pour la compétition concernée</li>
              </ul>
            </div>
          </td>
        </tr>

        <!-- CTA -->
        <tr>
          <td style="padding:0 32px 28px;text-align:center">
            <a href="${SITE_URL}/athlete-competition-registration-form"
               style="display:inline-block;background:linear-gradient(135deg,#f97316,#ea580c);color:#ffffff;padding:14px 36px;border-radius:12px;font-size:14px;font-weight:700;text-decoration:none;box-shadow:0 4px 12px rgba(249,115,22,0.35)">
              Soumettre une nouvelle demande
            </a>
          </td>
        </tr>

        <!-- Contact -->
        <tr>
          <td style="padding:0 32px 24px">
            <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:14px 16px;text-align:center">
              <p style="margin:0;font-size:12px;color:#64748b">
                Des questions ? Contactez votre fédération ou votre club pour obtenir de l'aide.
              </p>
            </div>
          </td>
        </tr>

        <!-- Footer -->
        <tr>
          <td style="padding:20px 32px;border-top:1px solid #e2e8f0;text-align:center;background:#f8fafc">
            <p style="margin:0;font-size:11px;color:#94a3b8">Cet email a été envoyé automatiquement par TKD365 Platform.</p>
            <p style="margin:4px 0 0;font-size:11px;color:#94a3b8">© 2026 Fédération Tunisienne de Taekwondo — <a href="${SITE_URL}" style="color:#3b82f6;text-decoration:none">TKD365</a></p>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}
