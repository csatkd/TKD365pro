// @ts-nocheck -- ported as-is from the original Next.js app (which built with ignoreBuildErrors)
import { NextRequest, NextResponse } from '../../../next-server';
import { Resend } from 'resend';

// Created per request so the server can start without RESEND_API_KEY configured.
const getResend = () => new Resend(process.env.RESEND_API_KEY);

export async function POST(request: NextRequest) {
  try {
    const { email, name } = await request.json();

    if (!email) {
      return NextResponse.json({ success: false, error: 'Email requis' }, { status: 400 });
    }

    const fromEmail = process.env.FROM_EMAIL || 'noreply@tkd365.pro';

    const { data, error } = await getResend().emails.send({
      from: fromEmail,
      to: [email],
      subject: 'Bienvenue sur TKD365 — Vérifiez votre adresse e-mail',
      html: `
        <!DOCTYPE html>
        <html lang="fr">
        <head>
          <meta charset="UTF-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1.0" />
          <title>Vérification e-mail — TKD365</title>
        </head>
        <body style="margin:0;padding:0;background:#f8fafc;font-family:'Segoe UI',Arial,sans-serif;">
          <table width="100%" cellpadding="0" cellspacing="0" style="background:#f8fafc;padding:40px 0;">
            <tr>
              <td align="center">
                <table width="600" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.08);">
                  <!-- Header -->
                  <tr>
                    <td style="background:linear-gradient(135deg,#1e3a5f 0%,#c0392b 100%);padding:32px 40px;text-align:center;">
                      <h1 style="color:#ffffff;margin:0;font-size:28px;font-weight:800;letter-spacing:-0.5px;">🥋 TKD365</h1>
                      <p style="color:rgba(255,255,255,0.85);margin:8px 0 0;font-size:14px;">Plateforme Fédérale de Taekwondo</p>
                    </td>
                  </tr>
                  <!-- Body -->
                  <tr>
                    <td style="padding:40px;">
                      <h2 style="color:#1e3a5f;font-size:22px;margin:0 0 16px;font-weight:700;">
                        Bienvenue${name ? `, ${name}` : ''} !
                      </h2>
                      <p style="color:#475569;font-size:15px;line-height:1.6;margin:0 0 24px;">
                        Merci de vous être inscrit sur la plateforme TKD365. Pour activer votre compte et accéder à toutes les fonctionnalités, veuillez vérifier votre adresse e-mail.
                      </p>
                      <p style="color:#475569;font-size:15px;line-height:1.6;margin:0 0 24px;">
                        Un code de vérification à 6 chiffres a été envoyé à votre adresse e-mail par Supabase. Saisissez ce code sur la page de vérification pour confirmer votre compte.
                      </p>
                      <div style="background:#f1f5f9;border-radius:12px;padding:20px;margin:0 0 24px;border-left:4px solid #c0392b;">
                        <p style="color:#1e3a5f;font-size:14px;margin:0;font-weight:600;">
                          📧 Vérifiez également votre dossier spam si vous ne trouvez pas le code.
                        </p>
                      </div>
                      <p style="color:#94a3b8;font-size:13px;margin:0;">
                        Si vous n'avez pas créé de compte sur TKD365, ignorez cet e-mail.
                      </p>
                    </td>
                  </tr>
                  <!-- Footer -->
                  <tr>
                    <td style="background:#f8fafc;padding:24px 40px;text-align:center;border-top:1px solid #e2e8f0;">
                      <p style="color:#94a3b8;font-size:12px;margin:0;">
                        © 2025 TKD365 — Fédération Ivoirienne de Taekwondo<br/>
                        Cet e-mail a été envoyé automatiquement, merci de ne pas y répondre.
                      </p>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
          </table>
        </body>
        </html>
      `,
    });

    if (error) {
      console.error('[email/signup-welcome] Resend error:', error);
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true, id: data?.id });
  } catch (err: any) {
    console.error('[email/signup-welcome] Unexpected error:', err);
    return NextResponse.json({ success: false, error: err.message || 'Erreur interne' }, { status: 500 });
  }
}
