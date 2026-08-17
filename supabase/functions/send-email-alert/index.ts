import { serve } from "https://deno.land/std@0.192.0/http/server.ts";

const RESEND_API_KEY = (globalThis as any).Deno?.env.get("RESEND_API_KEY") ?? "";
const ADMIN_EMAIL = (globalThis as any).Deno?.env.get("ADMIN_EMAIL") ?? "admin@tkd365.pro";
const FROM_EMAIL = (globalThis as any).Deno?.env.get("FROM_EMAIL") ?? "team@tkd365.pro";
const FROM_NAME = "TKD365 pro";

// Role-based recipient mapping — uses env-configurable admin email for production
const ROLE_EMAILS: Record<string, string[]> = {
  federation: [ADMIN_EMAIL],
  ligue:      [ADMIN_EMAIL],
  club:       [ADMIN_EMAIL],
  coach:      [ADMIN_EMAIL],
  arbitre:    [ADMIN_EMAIL],
  maitre:     [ADMIN_EMAIL],
  athlete:    [],
};

// Which roles receive which alert type
const ALERT_RECIPIENTS: Record<string, string[]> = {
  federation_event:                          ["federation", "ligue", "club"],
  formation_registration:                    ["federation", "ligue"],
  designation_assignment:                    ["arbitre", "federation"],
  schedule_change:                           ["federation", "ligue", "club", "coach", "arbitre"],
  athlete_certified:                         ["federation", "ligue", "club"],
  grade_passage_approved:                    ["federation", "ligue", "club", "maitre"],
  event_registration_confirmation:           [],
  competition_registration_confirmation:     [],
  match_assignment:                          ["federation", "coach"],
  training_reminder:                         ["coach", "athlete", "club"],
  roster_change:                             ["federation", "ligue", "club", "coach"],
  account_credentials:                       [],
  payment_receipt:                           [],
  official_summons:                          [],
  dossier_approved:                          [],
  dossier_rejected:                          [],
  email_confirmation:                        [],
  new_registration:                          [],
  new_registration_admin:                    ["federation"],
  invoice_created:                           [],
  license_expiry_alert:                      [],
  insurance_expiry_alert:                    [],
  // ── Competition lifecycle alerts ──────────────────────────────────────────
  registration_approved:                     [],
  bracket_published:                         ["federation", "coach", "club"],
  tatami_assigned:                           [],
  match_result:                              ["federation", "coach"],
};

interface EmailPayload {
  alertType: string;
  subject: string;
  title: string;
  body: string;
  details?: Record<string, string>;
  recipientEmail?: string;
  recipientName?: string;
  ctaLabel?: string;
  ctaUrl?: string;
  // Dossier-specific fields
  complianceScore?: number;
  feedbackSummary?: string;
  rejectionReason?: string;
  nextSteps?: string[];
  complianceBreakdown?: Record<string, number>;
  // Registration-specific
  memberRole?: string;
  confirmationCode?: string;
  verificationUrl?: string;
}

// Role display config
const ROLE_CONFIG: Record<string, { label: string; icon: string; color: string; bgColor: string; description: string }> = {
  athlete:    { label: "Athlète",    icon: "🥋", color: "#1e3a5f", bgColor: "#eff6ff", description: "Compétitions, grades, résultats" },
  coach:      { label: "Coach",      icon: "🏅", color: "#7c3aed", bgColor: "#f5f3ff", description: "Suivi des athlètes, équipes" },
  arbitre:    { label: "Arbitre",    icon: "⚖️", color: "#d97706", bgColor: "#fffbeb", description: "Arbitrage des matchs" },
  club:       { label: "Club",       icon: "🏢", color: "#059669", bgColor: "#f0fdf4", description: "Gestion du club et des membres" },
  maitre:     { label: "Maître",     icon: "🎓", color: "#dc2626", bgColor: "#fef2f2", description: "Passages de grades, formations" },
  federation: { label: "Fédération", icon: "🏛️", color: "#1e3a5f", bgColor: "#eff6ff", description: "Administration fédérale" },
  ligue:      { label: "Ligue",      icon: "🏆", color: "#0369a1", bgColor: "#f0f9ff", description: "Administration de ligue" },
};

function getRoleConfig(role?: string) {
  if (!role) return ROLE_CONFIG["athlete"];
  return ROLE_CONFIG[role.toLowerCase()] ?? ROLE_CONFIG["athlete"];
}

function buildEmailConfirmationHtml(payload: EmailPayload): string {
  const siteUrl = "https://tkd365.pro";
  const verifyUrl = payload.verificationUrl ?? payload.ctaUrl ?? `${siteUrl}/sign-up-login-screen`;
  const recipientName = payload.recipientName ?? "Membre";
  const role = getRoleConfig(payload.memberRole);

  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Confirmez votre adresse e-mail — TKD365</title>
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

        <!-- Role badge -->
        <tr>
          <td style="padding:28px 32px 0;text-align:center">
            <div style="display:inline-block;background:${role.bgColor};border:2px solid ${role.color}22;border-radius:16px;padding:12px 24px">
              <span style="font-size:28px">${role.icon}</span>
              <p style="margin:4px 0 0;font-size:13px;font-weight:700;color:${role.color}">${role.label}</p>
            </div>
          </td>
        </tr>

        <!-- Title -->
        <tr>
          <td style="padding:20px 32px 0;text-align:center">
            <h1 style="margin:0;font-size:22px;font-weight:800;color:#1e3a5f">Confirmez votre adresse e-mail</h1>
            <p style="margin:8px 0 0;font-size:14px;color:#64748b;line-height:1.6">
              Bonjour <strong style="color:#1e3a5f">${recipientName}</strong>, bienvenue sur la plateforme TKD365 !<br>
              Veuillez confirmer votre adresse e-mail pour activer votre compte.
            </p>
          </td>
        </tr>

        <!-- CTA Button -->
        <tr>
          <td style="padding:28px 32px;text-align:center">
            <a href="${verifyUrl}"
               style="display:inline-block;background:linear-gradient(135deg,#f97316,#ea580c);color:#ffffff;padding:16px 40px;border-radius:12px;font-size:15px;font-weight:700;text-decoration:none;letter-spacing:0.3px;box-shadow:0 4px 12px rgba(249,115,22,0.4)">
              ✅ Confirmer mon adresse e-mail
            </a>
            <p style="margin:12px 0 0;font-size:11px;color:#94a3b8">Ce lien est valable 24 heures</p>
          </td>
        </tr>

        <!-- Info box -->
        <tr>
          <td style="padding:0 32px 24px">
            <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:16px">
              <p style="margin:0 0 8px;font-size:13px;font-weight:700;color:#374151">📋 Votre inscription</p>
              <table width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td style="padding:4px 0;font-size:12px;color:#64748b;font-weight:600;width:40%">Rôle</td>
                  <td style="padding:4px 0;font-size:12px;color:#1e3a5f;font-weight:700">${role.icon} ${role.label}</td>
                </tr>
                <tr>
                  <td style="padding:4px 0;font-size:12px;color:#64748b;font-weight:600">E-mail</td>
                  <td style="padding:4px 0;font-size:12px;color:#1e3a5f">${payload.recipientEmail ?? ""}</td>
                </tr>
                <tr>
                  <td style="padding:4px 0;font-size:12px;color:#64748b;font-weight:600">Plateforme</td>
                  <td style="padding:4px 0;font-size:12px;color:#1e3a5f">TKD365 — tkd365.pro</td>
                </tr>
              </table>
            </div>
          </td>
        </tr>

        <!-- Security note -->
        <tr>
          <td style="padding:0 32px 24px">
            <div style="background:#fff7ed;border:1px solid #fed7aa;border-radius:12px;padding:14px 16px">
              <p style="margin:0;font-size:12px;color:#9a3412;font-weight:700">⚠️ Sécurité</p>
              <p style="margin:6px 0 0;font-size:12px;color:#c2410c;line-height:1.5">
                Si vous n'avez pas créé de compte sur TKD365, ignorez cet email. Votre adresse ne sera pas utilisée.
              </p>
            </div>
          </td>
        </tr>

        <!-- Alternative link -->
        <tr>
          <td style="padding:0 32px 24px;text-align:center">
            <p style="margin:0;font-size:11px;color:#94a3b8">Si le bouton ne fonctionne pas, copiez ce lien dans votre navigateur :</p>
            <p style="margin:4px 0 0;font-size:11px;color:#3b82f6;word-break:break-all">${verifyUrl}</p>
          </td>
        </tr>

        <!-- Footer -->
        <tr>
          <td style="padding:20px 32px;border-top:1px solid #e2e8f0;text-align:center;background:#f8fafc">
            <p style="margin:0;font-size:11px;color:#94a3b8">Cet email a été envoyé automatiquement par TKD365 Platform.</p>
            <p style="margin:4px 0 0;font-size:11px;color:#94a3b8">© ${new Date().getFullYear()} Fédération Tunisienne de Taekwondo — <a href="https://tkd365.pro" style="color:#3b82f6;text-decoration:none">tkd365.pro</a></p>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

function buildNewRegistrationHtml(payload: EmailPayload): string {
  const siteUrl = "https://tkd365.pro";
  const dashboardUrl = payload.ctaUrl ?? `${siteUrl}/sign-up-login-screen`;
  const recipientName = payload.recipientName ?? "Membre";
  const role = getRoleConfig(payload.memberRole);

  const detailRows = payload.details
    ? Object.entries(payload.details)
        .map(([k, v]) =>
          `<tr>
            <td style="padding:7px 14px;font-size:12px;color:#64748b;font-weight:600;white-space:nowrap;width:40%">${k}</td>
            <td style="padding:7px 14px;font-size:12px;color:#1e3a5f;font-weight:500">${v}</td>
          </tr>`
        )
        .join("")
    : "";

  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Bienvenue sur TKD365 — Inscription confirmée</title>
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

        <!-- Welcome banner -->
        <tr>
          <td style="background:linear-gradient(135deg,${role.bgColor},#ffffff);padding:28px 32px;text-align:center;border-bottom:3px solid ${role.color}22">
            <div style="font-size:48px;margin-bottom:8px">${role.icon}</div>
            <h1 style="margin:0;font-size:24px;font-weight:800;color:#1e3a5f">Bienvenue, ${recipientName} !</h1>
            <p style="margin:8px 0 0;font-size:14px;color:#64748b">Votre inscription en tant que <strong style="color:${role.color}">${role.label}</strong> a été enregistrée avec succès.</p>
          </td>
        </tr>

        <!-- Status badge -->
        <tr>
          <td style="padding:24px 32px 0;text-align:center">
            <span style="display:inline-block;background:#fef9c3;color:#854d0e;border:1px solid #fde047;border-radius:999px;padding:6px 20px;font-size:12px;font-weight:700">
              ⏳ En attente de validation fédérale
            </span>
          </td>
        </tr>

        <!-- Body text -->
        <tr>
          <td style="padding:20px 32px">
            <p style="margin:0 0 16px;font-size:14px;color:#374151;line-height:1.7">
              ${payload.body.replace(/\n/g, "<br>")}
            </p>

            ${detailRows ? `
            <div style="margin-bottom:20px">
              <p style="margin:0 0 8px;font-size:13px;font-weight:700;color:#374151">📋 Détails de votre inscription</p>
              <table width="100%" cellpadding="0" cellspacing="0" style="background:#f8fafc;border-radius:12px;overflow:hidden;border:1px solid #e2e8f0">
                ${detailRows}
              </table>
            </div>` : ""}

            <!-- Next steps -->
            <div style="background:${role.bgColor};border:1px solid ${role.color}22;border-radius:12px;padding:16px">
              <p style="margin:0 0 10px;font-size:13px;font-weight:700;color:${role.color}">📌 Prochaines étapes</p>
              <ul style="margin:0;padding-left:18px">
                <li style="font-size:12px;color:#374151;margin-bottom:6px;line-height:1.5">✅ Confirmez votre adresse e-mail (vérifiez votre boîte mail)</li>
                <li style="font-size:12px;color:#374151;margin-bottom:6px;line-height:1.5">⏳ Votre dossier sera examiné par l'administration fédérale</li>
                <li style="font-size:12px;color:#374151;margin-bottom:6px;line-height:1.5">📧 Vous recevrez un email de confirmation d'activation de votre compte</li>
                <li style="font-size:12px;color:#374151;line-height:1.5">🔑 Accédez à votre espace dédié après validation</li>
              </ul>
            </div>
          </td>
        </tr>

        <!-- CTA -->
        <tr>
          <td style="padding:0 32px 28px;text-align:center">
            <a href="${dashboardUrl}"
               style="display:inline-block;background:linear-gradient(135deg,#f97316,#ea580c);color:#ffffff;padding:14px 36px;border-radius:12px;font-size:14px;font-weight:700;text-decoration:none;box-shadow:0 4px 12px rgba(249,115,22,0.35)">
              Accéder à la plateforme TKD365
            </a>
          </td>
        </tr>

        <!-- Contact -->
        <tr>
          <td style="padding:0 32px 24px">
            <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:14px 16px;text-align:center">
              <p style="margin:0;font-size:12px;color:#64748b">
                Des questions ? Contactez-nous à <a href="mailto:federation@tkd.tn" style="color:#3b82f6;text-decoration:none;font-weight:600">federation@tkd.tn</a>
              </p>
            </div>
          </td>
        </tr>

        <!-- Footer -->
        <tr>
          <td style="padding:20px 32px;border-top:1px solid #e2e8f0;text-align:center;background:#f8fafc">
            <p style="margin:0;font-size:11px;color:#94a3b8">Cet email a été envoyé automatiquement par TKD365 Platform.</p>
            <p style="margin:4px 0 0;font-size:11px;color:#94a3b8">© ${new Date().getFullYear()} Fédération Tunisienne de Taekwondo — <a href="https://tkd365.pro" style="color:#3b82f6;text-decoration:none">tkd365.pro</a></p>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

function buildNewRegistrationAdminHtml(payload: EmailPayload): string {
  const siteUrl = "https://tkd365.pro";
  const role = getRoleConfig(payload.memberRole);

  const detailRows = payload.details
    ? Object.entries(payload.details)
        .map(([k, v]) =>
          `<tr>
            <td style="padding:7px 14px;font-size:12px;color:#64748b;font-weight:600;white-space:nowrap;width:40%">${k}</td>
            <td style="padding:7px 14px;font-size:12px;color:#1e3a5f;font-weight:500">${v}</td>
          </tr>`
        )
        .join("")
    : "";

  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Nouvelle inscription — TKD365 Admin</title>
</head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:Arial,sans-serif">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:32px 16px">
    <tr><td align="center">
      <table width="600" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.08)">

        <!-- Header -->
        <tr>
          <td style="background:linear-gradient(135deg,#1e3a5f 0%,#2d5a8e 100%);padding:28px 32px;text-align:center">
            <p style="margin:0;font-size:24px;font-weight:800;color:#ffffff;letter-spacing:-0.5px">🥋 TKD365 — Admin</p>
            <p style="margin:4px 0 0;font-size:12px;color:#93c5fd;letter-spacing:0.5px">NOTIFICATION ADMINISTRATIVE</p>
          </td>
        </tr>

        <!-- Alert -->
        <tr>
          <td style="padding:24px 32px 0;text-align:center">
            <span style="display:inline-block;background:#fef9c3;color:#854d0e;border:1px solid #fde047;border-radius:999px;padding:6px 20px;font-size:13px;font-weight:700">
              🆕 Nouvelle inscription — ${role.icon} ${role.label}
            </span>
          </td>
        </tr>

        <!-- Body -->
        <tr>
          <td style="padding:20px 32px">
            <p style="margin:0 0 16px;font-size:14px;color:#374151;line-height:1.7">
              Un nouveau membre vient de s'inscrire sur la plateforme TKD365 et attend validation.
            </p>

            ${detailRows ? `
            <div style="margin-bottom:20px">
              <p style="margin:0 0 8px;font-size:13px;font-weight:700;color:#374151">📋 Informations du nouveau membre</p>
              <table width="100%" cellpadding="0" cellspacing="0" style="background:#f8fafc;border-radius:12px;overflow:hidden;border:1px solid #e2e8f0">
                ${detailRows}
              </table>
            </div>` : ""}

            <div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:12px;padding:14px 16px">
              <p style="margin:0;font-size:13px;font-weight:700;color:#1d4ed8">⚡ Action requise</p>
              <p style="margin:6px 0 0;font-size:12px;color:#1e40af;line-height:1.5">
                Veuillez examiner ce dossier et valider ou rejeter l'inscription depuis le panneau d'administration.
              </p>
            </div>
          </td>
        </tr>

        <!-- CTA -->
        <tr>
          <td style="padding:0 32px 28px;text-align:center">
            <a href="${siteUrl}/admin-users"
               style="display:inline-block;background:linear-gradient(135deg,#1e3a5f,#2d5a8e);color:#ffffff;padding:14px 36px;border-radius:12px;font-size:14px;font-weight:700;text-decoration:none">
              Gérer les inscriptions
            </a>
          </td>
        </tr>

        <!-- Footer -->
        <tr>
          <td style="padding:20px 32px;border-top:1px solid #e2e8f0;text-align:center;background:#f8fafc">
            <p style="margin:0;font-size:11px;color:#94a3b8">Notification automatique — TKD365 Platform</p>
            <p style="margin:4px 0 0;font-size:11px;color:#94a3b8">© ${new Date().getFullYear()} Fédération Tunisienne de Taekwondo</p>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

function buildInvoiceCreatedHtml(payload: EmailPayload): string {
  const siteUrl = "https://tkd365.pro";
  const dashboardUrl = payload.ctaUrl ?? `${siteUrl}/sign-up-login-screen`;
  const recipientName = payload.recipientName ?? "Membre";
  const role = getRoleConfig(payload.memberRole);

  const detailRows = payload.details
    ? Object.entries(payload.details)
        .map(([k, v]) =>
          `<tr>
            <td style="padding:7px 14px;font-size:12px;color:#64748b;font-weight:600;white-space:nowrap;width:40%">${k}</td>
            <td style="padding:7px 14px;font-size:12px;color:#1e3a5f;font-weight:500">${v}</td>
          </tr>`
        )
        .join("")
    : "";

  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Facture créée — TKD365</title>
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

        <!-- Welcome banner -->
        <tr>
          <td style="background:linear-gradient(135deg,${role.bgColor},#ffffff);padding:28px 32px;text-align:center;border-bottom:3px solid ${role.color}22">
            <div style="font-size:48px;margin-bottom:8px">${role.icon}</div>
            <h1 style="margin:0;font-size:24px;font-weight:800;color:#1e3a5f">Facture créée</h1>
            <p style="margin:8px 0 0;font-size:14px;color:#64748b">Votre facture a été créée avec succès.</p>
          </td>
        </tr>

        <!-- Status badge -->
        <tr>
          <td style="padding:24px 32px 0;text-align:center">
            <span style="display:inline-block;background:#fef9c3;color:#854d0e;border:1px solid #fde047;border-radius:999px;padding:6px 20px;font-size:12px;font-weight:700">
              ⏳ En attente de paiement
            </span>
          </td>
        </tr>

        <!-- Body text -->
        <tr>
          <td style="padding:20px 32px">
            <p style="margin:0 0 16px;font-size:14px;color:#374151;line-height:1.7">
              ${payload.body.replace(/\n/g, "<br>")}
            </p>

            ${detailRows ? `
            <div style="margin-bottom:20px">
              <p style="margin:0 0 8px;font-size:13px;font-weight:700;color:#374151">📋 Détails de la facture</p>
              <table width="100%" cellpadding="0" cellspacing="0" style="background:#f8fafc;border-radius:12px;overflow:hidden;border:1px solid #e2e8f0">
                ${detailRows}
              </table>
            </div>` : ""}

            <!-- Next steps -->
            <div style="background:${role.bgColor};border:1px solid ${role.color}22;border-radius:12px;padding:16px">
              <p style="margin:0 0 10px;font-size:13px;font-weight:700;color:${role.color}">📌 Prochaines étapes</p>
              <ul style="margin:0;padding-left:18px">
                <li style="font-size:12px;color:#374151;margin-bottom:6px;line-height:1.5">✅ Confirmez votre adresse e-mail (vérifiez votre boîte mail)</li>
                <li style="font-size:12px;color:#374151;margin-bottom:6px;line-height:1.5">⏳ Votre dossier sera examiné par l'administration fédérale</li>
                <li style="font-size:12px;color:#374151;margin-bottom:6px;line-height:1.5">📧 Vous recevrez un email de confirmation d'activation de votre compte</li>
                <li style="font-size:12px;color:#374151;line-height:1.5">🔑 Accédez à votre espace dédié après validation</li>
              </ul>
            </div>
          </td>
        </tr>

        <!-- CTA -->
        <tr>
          <td style="padding:0 32px 28px;text-align:center">
            <a href="${dashboardUrl}"
               style="display:inline-block;background:linear-gradient(135deg,#f97316,#ea580c);color:#ffffff;padding:14px 36px;border-radius:12px;font-size:14px;font-weight:700;text-decoration:none;box-shadow:0 4px 12px rgba(249,115,22,0.35)">
              Accéder à la plateforme TKD365
            </a>
          </td>
        </tr>

        <!-- Contact -->
        <tr>
          <td style="padding:0 32px 24px">
            <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:14px 16px;text-align:center">
              <p style="margin:0;font-size:12px;color:#64748b">
                Des questions ? Contactez-nous à <a href="mailto:federation@tkd.tn" style="color:#3b82f6;text-decoration:none;font-weight:600">federation@tkd.tn</a>
              </p>
            </div>
          </td>
        </tr>

        <!-- Footer -->
        <tr>
          <td style="padding:20px 32px;border-top:1px solid #e2e8f0;text-align:center;background:#f8fafc">
            <p style="margin:0;font-size:11px;color:#94a3b8">Cet email a été envoyé automatiquement par TKD365 Platform.</p>
            <p style="margin:4px 0 0;font-size:11px;color:#94a3b8">© ${new Date().getFullYear()} Fédération Tunisienne de Taekwondo — <a href="https://tkd365.pro" style="color:#3b82f6;text-decoration:none">tkd365.pro</a></p>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

function buildExpiryAlertHtml(payload: EmailPayload): string {
  const siteUrl = "https://tkd365.pro";
  const ctaUrl = payload.ctaUrl ?? `${siteUrl}/email-notifications`;
  const ctaLabel = payload.ctaLabel ?? "Gérer les renouvellements";
  const isLicense = payload.alertType === "license_expiry_alert";
  const accentColor = isLicense ? "#2563eb" : "#7c3aed";
  const accentBg = isLicense ? "#eff6ff" : "#f5f3ff";
  const icon = isLicense ? "🪪" : "🛡️";
  const typeLabel = isLicense ? "Licence" : "Assurance";

  const detailRows = payload.details
    ? Object.entries(payload.details)
        .map(([k, v]) => `<tr>
          <td style="padding:6px 14px;font-size:12px;color:#64748b;font-weight:600;width:40%">${k}</td>
          <td style="padding:6px 14px;font-size:12px;color:#1e3a5f;font-weight:500">${v}</td>
        </tr>`)
        .join("")
    : "";

  return `<!DOCTYPE html>
<html lang="fr">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Alerte expiration ${typeLabel} — TKD365</title></head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:Arial,sans-serif">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:32px 16px">
    <tr><td align="center">
      <table width="600" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.08)">
        <tr>
          <td style="background:linear-gradient(135deg,#1e3a5f 0%,#2d5a8e 100%);padding:24px 32px;text-align:center">
            <p style="margin:0;font-size:22px;font-weight:800;color:#ffffff">🥋 TKD365</p>
            <p style="margin:4px 0 0;font-size:11px;color:#93c5fd;letter-spacing:0.5px">FÉDÉRATION TUNISIENNE DE TAEKWONDO</p>
          </td>
        </tr>
        <tr>
          <td style="background:${accentBg};border-bottom:3px solid ${accentColor}22;padding:24px 32px;text-align:center">
            <div style="font-size:40px">${icon}</div>
            <h1 style="margin:8px 0 0;font-size:20px;font-weight:800;color:#1e3a5f">${payload.title}</h1>
            <p style="margin:6px 0 0;font-size:13px;color:#64748b;line-height:1.6">${payload.body}</p>
          </td>
        </tr>
        <tr>
          <td style="padding:24px 32px 0">
            <div style="background:#fff7ed;border:1px solid #fed7aa;border-radius:12px;padding:14px 16px;text-align:center">
              <p style="margin:0;font-size:13px;color:#9a3412;font-weight:700">⚠️ Action requise avant expiration</p>
            </div>
          </td>
        </tr>
        ${detailRows ? `
        <tr>
          <td style="padding:20px 32px 0">
            <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden">
              <table width="100%" cellpadding="0" cellspacing="0">
                <tr><td colspan="2" style="padding:10px 14px;background:#f1f5f9;font-size:12px;font-weight:700;color:#374151">📋 Détails</td></tr>
                ${detailRows}
              </table>
            </div>
          </td>
        </tr>` : ""}
        <tr>
          <td style="padding:24px 32px;text-align:center">
            <a href="${ctaUrl}" style="display:inline-block;background:${accentColor};color:#ffffff;padding:12px 28px;border-radius:10px;font-size:14px;font-weight:700;text-decoration:none">${ctaLabel}</a>
          </td>
        </tr>
        <tr>
          <td style="padding:16px 32px 24px;border-top:1px solid #e2e8f0;text-align:center;background:#f8fafc">
            <p style="margin:0;font-size:11px;color:#94a3b8">Cet email a été envoyé automatiquement par TKD365 Platform.</p>
            <p style="margin:4px 0 0;font-size:11px;color:#94a3b8">© ${new Date().getFullYear()} Fédération Tunisienne de Taekwondo — <a href="https://tkd365.pro" style="color:#3b82f6;text-decoration:none">tkd365.pro</a></p>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

function buildEmailHtml(payload: EmailPayload): string {
  // Route to specialized templates
  if (payload.alertType === "email_confirmation") {
    return buildEmailConfirmationHtml(payload);
  }
  if (payload.alertType === "new_registration") {
    return buildNewRegistrationHtml(payload);
  }
  if (payload.alertType === "new_registration_admin") {
    return buildNewRegistrationAdminHtml(payload);
  }
  if (payload.alertType === "license_expiry_alert" || payload.alertType === "insurance_expiry_alert") {
    return buildExpiryAlertHtml(payload);
  }

  const detailRows = payload.details
    ? Object.entries(payload.details)
        .map(
          ([k, v]) =>
            `<tr><td style="padding:6px 12px;font-size:13px;color:#64748b;font-weight:600;white-space:nowrap">${k}</td>
             <td style="padding:6px 12px;font-size:13px;color:#1e3a5f">${v}</td></tr>`
        )
        .join("")
    : "";

  const alertColors: Record<string, string> = {
    federation_event:                        "#f97316",
    formation_registration:                  "#3b82f6",
    designation_assignment:                  "#8b5cf6",
    schedule_change:                         "#ef4444",
    athlete_certified:                       "#16a34a",
    grade_passage_approved:                  "#0ea5e9",
    event_registration_confirmation:         "#10b981",
    competition_registration_confirmation:   "#f97316",
    match_assignment:                        "#f59e0b",
    training_reminder:                       "#6366f1",
    roster_change:                           "#ec4899",
    account_credentials:                     "#1e3a5f",
    payment_receipt:                         "#16a34a",
    official_summons:                        "#8b5cf6",
    dossier_approved:                        "#16a34a",
    dossier_rejected:                        "#dc2626",
  };
  const accentColor = alertColors[payload.alertType] ?? "#f97316";
  const isCredentials = payload.alertType === "account_credentials";
  const isPayment = payload.alertType === "payment_receipt";
  const isSummons = payload.alertType === "official_summons";
  const isDossierApproved = payload.alertType === "dossier_approved";
  const isDossierRejected = payload.alertType === "dossier_rejected";
  const isCompetitionReg = payload.alertType === "competition_registration_confirmation";

  const tkdCode = isCompetitionReg && payload.details ? payload.details["Code TKD"] ?? "" : "";
  const deadlineValue = isCompetitionReg && payload.details ? payload.details["Clôture inscriptions"] ?? "" : "";

  const breakdownRows = payload.complianceBreakdown
    ? Object.entries(payload.complianceBreakdown)
        .map(([k, v]) => {
          const color = v >= 80 ? "#16a34a" : v >= 60 ? "#d97706" : "#dc2626";
          const label = k.charAt(0).toUpperCase() + k.slice(1);
          return `<tr>
            <td style="padding:5px 12px;font-size:12px;color:#64748b;font-weight:600">${label}</td>
            <td style="padding:5px 12px">
              <div style="display:flex;align-items:center;gap:8px">
                <div style="flex:1;background:#e2e8f0;border-radius:999px;height:6px;overflow:hidden">
                  <div style="width:${v}%;background:${color};height:6px;border-radius:999px"></div>
                </div>
                <span style="font-size:12px;font-weight:700;color:${color};min-width:32px;text-align:right">${v}%</span>
              </div>
            </td>
          </tr>`;
        })
        .join("")
    : "";

  const nextStepsHtml = payload.nextSteps && payload.nextSteps.length > 0
    ? `<ul style="margin:8px 0 0;padding-left:20px">
        ${payload.nextSteps.map((s) => `<li style="font-size:13px;color:#1e3a5f;margin-bottom:4px;line-height:1.5">${s}</li>`).join("")}
       </ul>`
    : "";

  return `<!DOCTYPE html>
<html lang="fr">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:Arial,sans-serif">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:32px 16px">
    <tr><td align="center">
      <table width="600" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.08)">
        <!-- Header -->
        <tr>
          <td style="background:#1e3a5f;padding:24px 32px;text-align:center">
            <p style="margin:0;font-size:22px;font-weight:800;color:#ffffff;letter-spacing:-0.5px">🥋 TKD365 pro</p>
            <p style="margin:4px 0 0;font-size:12px;color:#94a3b8">Fédération Tunisienne de Taekwondo</p>
          </td>
        </tr>
        <!-- Alert badge -->
        <tr>
          <td style="padding:24px 32px 0;text-align:center">
            <span style="display:inline-block;background:${accentColor}1a;color:${accentColor};border:1px solid ${accentColor}33;border-radius:999px;padding:4px 16px;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.5px">
              ${payload.title}
            </span>
          </td>
        </tr>
        <!-- Body -->
        <tr>
          <td style="padding:20px 32px">
            <p style="margin:0 0 16px;font-size:15px;color:#1e3a5f;line-height:1.6">${payload.body.replace(/\n/g, '<br>')}</p>
            ${
              detailRows
                ? `<table width="100%" cellpadding="0" cellspacing="0" style="background:#f8fafc;border-radius:12px;overflow:hidden;border:1px solid #e2e8f0">
                     ${detailRows}
                   </table>`
                : ""
            }
            ${isDossierApproved ? `
            <div style="margin-top:20px;padding:16px;background:#f0fdf4;border:1px solid #bbf7d0;border-radius:12px">
              <p style="margin:0;font-size:14px;color:#166534;font-weight:700">✅ Dossier Approuvé</p>
              <p style="margin:6px 0 0;font-size:13px;color:#15803d;line-height:1.5">Votre dossier de participation a été examiné et validé par la fédération.</p>
              ${payload.complianceScore !== undefined ? `
              <div style="margin-top:12px">
                <span style="font-size:13px;color:#166534;font-weight:600">Score de conformité : </span>
                <span style="font-size:20px;font-weight:800;color:#16a34a">${payload.complianceScore}%</span>
              </div>` : ""}
            </div>` : ""}
            ${isDossierRejected ? `
            <div style="margin-top:20px;padding:16px;background:#fef2f2;border:1px solid #fecaca;border-radius:12px">
              <p style="margin:0;font-size:14px;color:#991b1b;font-weight:700">❌ Dossier Rejeté</p>
              <p style="margin:6px 0 0;font-size:13px;color:#b91c1c;line-height:1.5">Votre dossier n'a pas pu être validé. Veuillez consulter les motifs et soumettre un dossier corrigé.</p>
              ${payload.complianceScore !== undefined ? `
              <div style="margin-top:12px">
                <span style="font-size:13px;color:#991b1b;font-weight:600">Score de conformité : </span>
                <span style="font-size:20px;font-weight:800;color:#dc2626">${payload.complianceScore}%</span>
              </div>` : ""}
            </div>` : ""}
            ${(isDossierApproved || isDossierRejected) && payload.feedbackSummary ? `
            <div style="margin-top:16px;padding:16px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px">
              <p style="margin:0 0 6px;font-size:13px;color:#374151;font-weight:700">💬 Commentaires de la fédération</p>
              <p style="margin:0;font-size:13px;color:#4b5563;line-height:1.6;font-style:italic">"${payload.feedbackSummary}"</p>
            </div>` : ""}
            ${isDossierRejected && payload.rejectionReason ? `
            <div style="margin-top:12px;padding:16px;background:#fff7ed;border:1px solid #fed7aa;border-radius:12px">
              <p style="margin:0 0 6px;font-size:13px;color:#9a3412;font-weight:700">⚠️ Motif officiel du rejet</p>
              <p style="margin:0;font-size:13px;color:#c2410c;line-height:1.6">${payload.rejectionReason}</p>
            </div>` : ""}
            ${(isDossierApproved || isDossierRejected) && breakdownRows ? `
            <div style="margin-top:16px">
              <p style="margin:0 0 8px;font-size:13px;color:#374151;font-weight:700">📊 Détail de conformité par critère</p>
              <table width="100%" cellpadding="0" cellspacing="0" style="background:#f8fafc;border-radius:12px;overflow:hidden;border:1px solid #e2e8f0">
                ${breakdownRows}
              </table>
            </div>` : ""}
            ${(isDossierApproved || isDossierRejected) && payload.nextSteps && payload.nextSteps.length > 0 ? `
            <div style="margin-top:16px;padding:16px;background:#eff6ff;border:1px solid #bfdbfe;border-radius:12px">
              <p style="margin:0 0 4px;font-size:13px;color:#1d4ed8;font-weight:700">📋 Prochaines étapes</p>
              ${nextStepsHtml}
            </div>` : ""}
            ${isCompetitionReg ? `
            <div style="margin-top:20px;padding:20px;background:linear-gradient(135deg,#fff7ed,#fef3c7);border:2px solid #f97316;border-radius:16px;text-align:center">
              <p style="margin:0 0 6px;font-size:12px;color:#9a3412;font-weight:700;text-transform:uppercase;letter-spacing:1px">🏅 Votre Code TKD</p>
              <p style="margin:0;font-size:28px;font-weight:900;color:#ea580c;letter-spacing:4px;font-family:monospace">${tkdCode}</p>
              <p style="margin:8px 0 0;font-size:11px;color:#c2410c">Présentez ce code lors de la vérification sur place</p>
            </div>
            ${deadlineValue ? `
            <div style="margin-top:16px;padding:14px 16px;background:#fef9c3;border:1px solid #fde047;border-radius:12px">
              <p style="margin:0;font-size:13px;color:#854d0e;font-weight:700">⏰ Rappel : Clôture des inscriptions</p>
              <p style="margin:2px 0 0;font-size:13px;color:#92400e">${deadlineValue}</p>
            </div>` : ""}
            <div style="margin-top:16px;padding:14px 16px;background:#f0fdf4;border:1px solid #bbf7d0;border-radius:12px">
              <p style="margin:0 0 4px;font-size:13px;color:#166534;font-weight:700">✅ Prochaines étapes</p>
              <ul style="margin:6px 0 0;padding-left:18px">
                <li style="font-size:12px;color:#15803d;margin-bottom:3px;line-height:1.5">Votre inscription est en attente de validation par le staff fédéral</li>
                <li style="font-size:12px;color:#15803d;margin-bottom:3px;line-height:1.5">Préparez votre certificat médical et votre licence fédérale</li>
                <li style="font-size:12px;color:#15803d;margin-bottom:3px;line-height:1.5">Vous recevrez un email de confirmation définitive après validation</li>
              </ul>
            </div>` : ""}
            ${isCredentials ? `
            <div style="margin-top:20px;padding:16px;background:#fff7ed;border:1px solid #fed7aa;border-radius:12px">
              <p style="margin:0;font-size:13px;color:#9a3412;font-weight:600">⚠️ Sécurité</p>
              <p style="margin:6px 0 0;font-size:12px;color:#c2410c;line-height:1.5">Veuillez changer votre mot de passe lors de votre première connexion. Ne partagez jamais vos identifiants.</p>
            </div>` : ""}
            ${isPayment ? `
            <div style="margin-top:20px;padding:16px;background:#f0fdf4;border:1px solid #bbf7d0;border-radius:12px">
              <p style="margin:0;font-size:13px;color:#166534;font-weight:600">✅ Paiement confirmé</p>
              <p style="margin:6px 0 0;font-size:12px;color:#15803d;line-height:1.5">Conservez cet email comme reçu de paiement.</p>
            </div>` : ""}
            ${isSummons ? `
            <div style="margin-top:20px;padding:16px;background:#faf5ff;border:1px solid #e9d5ff;border-radius:12px">
              <p style="margin:0;font-size:13px;color:#6b21a8;font-weight:600">📋 Convocation officielle</p>
              <p style="margin:6px 0 0;font-size:12px;color:#7c3aed;line-height:1.5">Veuillez confirmer votre présence via votre espace arbitre sur la plateforme TKD.</p>
            </div>` : ""}
            ${payload.ctaLabel && payload.ctaUrl ? `
            <div style="margin-top:24px;text-align:center">
              <a href="${payload.ctaUrl}" style="display:inline-block;background:#f97316;color:#ffffff;padding:12px 28px;border-radius:10px;font-size:14px;font-weight:700;text-decoration:none">${payload.ctaLabel}</a>
            </div>` : ""}
          </td>
        </tr>
        <!-- Footer -->
        <tr>
          <td style="padding:20px 32px;border-top:1px solid #e2e8f0;text-align:center">
            <p style="margin:0;font-size:11px;color:#94a3b8">Cet email a été envoyé automatiquement par TKD365 pro.</p>
            <p style="margin:4px 0 0;font-size:11px;color:#94a3b8">© ${new Date().getFullYear()} Fédération Tunisienne de Taekwondo</p>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

serve(async (req) => {
  // ✅ CORS preflight
  if (req.method === "OPTIONS") {
    return new Response("ok", {
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Access-Control-Allow-Headers": "*",
      },
    });
  }

  // Guard: if RESEND_API_KEY is not configured, return graceful no-op
  if (!RESEND_API_KEY || RESEND_API_KEY === "your-resend-api-key-here") {
    return new Response(
      JSON.stringify({ success: false, message: "Email service not configured. Set RESEND_API_KEY in Edge Function secrets." }),
      { status: 200, headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" } }
    );
  }

  try {
    const payload: EmailPayload = await req.json();
    const { alertType, subject, recipientEmail, recipientName } = payload;

    // Determine recipients
    let toEmails: string[] = [];

    if (recipientEmail) {
      toEmails = [recipientEmail];
    } else {
      const targetRoles = ALERT_RECIPIENTS[alertType] ?? [];
      toEmails = targetRoles.flatMap((role) => ROLE_EMAILS[role] ?? []);
      toEmails = [...new Set(toEmails)];
    }

    if (toEmails.length === 0) {
      return new Response(JSON.stringify({ success: true, message: "No recipients for this alert type" }), {
        headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" },
      });
    }

    const html = buildEmailHtml(payload);

    // Send via Resend API
    const resendRes = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${RESEND_API_KEY}`,
      },
      body: JSON.stringify({
        from: `${FROM_NAME} <${FROM_EMAIL}>`,
        to: toEmails,
        subject: subject,
        html: html,
      }),
    });

    const resendData = await resendRes.json();

    if (!resendRes.ok) {
      throw new Error(resendData?.message ?? "Resend API error");
    }

    return new Response(
      JSON.stringify({ success: true, emailId: resendData.id, recipients: toEmails }),
      {
        headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" },
      }
    );
  } catch (error) {
    return new Response(
      JSON.stringify({ error: (error as Error).message }),
      {
        status: 500,
        headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" },
      }
    );
  }
});
