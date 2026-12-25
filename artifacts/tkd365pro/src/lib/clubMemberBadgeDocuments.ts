import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QRCodeSVG } from 'qrcode.react';
import { withStandardFooterText } from '@/lib/footerBranding';

export interface ClubMemberBadgeDesign {
  background_color: string;
  accent_color: string;
  header_text: string;
  footer_text: string;
}

export interface ClubMemberBadgeRecipient {
  full_name: string;
  role: string;
  club_name: string;
  club_logo_url: string | null;
  member_status: string;
  license_no: string | null;
  belt_grade: string | null;
  joined_at: string | null;
  qr_token: string;
}

function escapeHtml(value: string | null | undefined): string {
  return String(value ?? '—').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character] ?? character);
}

function safeColor(value: string, fallback: string): string {
  return /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
}

function formatDate(value: string | null): string {
  if (!value) return '—';
  const date = new Date(`${value.slice(0, 10)}T00:00:00`);
  return Number.isNaN(date.getTime())
    ? escapeHtml(value)
    : date.toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });
}

export function generateClubMemberBadgeHTML(
  design: ClubMemberBadgeDesign,
  recipient: ClubMemberBadgeRecipient,
): string {
  const accent = safeColor(design.accent_color, '#1e3a5f');
  const background = safeColor(design.background_color, '#FFFFFF');
  const qr = renderToStaticMarkup(
    React.createElement(QRCodeSVG, {
      value: recipient.qr_token,
      size: 132,
      level: 'Q',
      includeMargin: true,
    }),
  );
  const logo = recipient.club_logo_url
    ? `<img class="club-logo" src="${escapeHtml(recipient.club_logo_url)}" alt="Logo ${escapeHtml(recipient.club_name)}">`
    : `<div class="club-monogram" aria-label="Initiales du club">${escapeHtml(recipient.club_name.slice(0, 3).toUpperCase())}</div>`;
  const memberStatus = recipient.member_status === 'actif' ? 'ACTIF' : 'INACTIF';

  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Badge membre — ${escapeHtml(recipient.full_name)}</title>
  <style>
    @page { size: 105mm 148mm; margin: 0; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    html, body { margin: 0; padding: 0; font-family: Arial, sans-serif; color: #172033; }
    .face { position: relative; width: 105mm; height: 148mm; overflow: hidden; page-break-after: always; background: ${background}; }
    .face:last-child { page-break-after: auto; }
    .top-accent, .bottom-accent { height: 5mm; background: ${accent}; }
    .front { display: flex; flex-direction: column; align-items: center; padding: 10mm 9mm 8mm; }
    .front .top-accent { position: absolute; top: 0; left: 0; right: 0; }
    .club-brand { display: flex; flex-direction: column; align-items: center; gap: 3mm; margin-top: 3mm; text-align: center; }
    .club-logo, .club-monogram { width: 28mm; height: 28mm; object-fit: contain; border-radius: 50%; }
    .club-monogram { display: flex; align-items: center; justify-content: center; background: ${accent}; color: #fff; font-size: 18pt; font-weight: 800; }
    .club-name { color: ${accent}; font-size: 14pt; font-weight: 800; text-transform: uppercase; line-height: 1.15; overflow-wrap: anywhere; }
    .badge-title { margin-top: 5mm; color: ${accent}; font-size: 9pt; font-weight: 700; letter-spacing: 2mm; }
    .member-name { margin-top: 10mm; font-size: 20pt; font-weight: 800; text-align: center; text-transform: uppercase; overflow-wrap: anywhere; }
    .member-role { margin-top: 3mm; padding: 2mm 5mm; border-radius: 99px; background: ${accent}; color: #fff; font-size: 9pt; font-weight: 700; text-transform: uppercase; }
    .member-grade { margin-top: 7mm; color: #475569; font-size: 10pt; }
    .member-number { margin-top: 3mm; color: #475569; font-family: monospace; font-size: 9pt; }
    .status { margin-top: 8mm; padding: 2mm 6mm; border: 0.5mm solid ${accent}; border-radius: 99px; color: ${accent}; font-size: 8pt; font-weight: 800; letter-spacing: 1mm; }
    .back { display: flex; flex-direction: column; align-items: center; padding: 9mm 10mm 8mm; }
    .back .top-accent { position: absolute; top: 0; left: 0; right: 0; }
    .back-title { margin-top: 4mm; color: ${accent}; font-size: 10pt; font-weight: 800; text-transform: uppercase; letter-spacing: 1mm; text-align: center; }
    .back-name { margin-top: 4mm; font-size: 13pt; font-weight: 800; text-align: center; text-transform: uppercase; overflow-wrap: anywhere; }
    .qr-frame { display: flex; align-items: center; justify-content: center; width: 42mm; height: 42mm; margin-top: 7mm; padding: 2mm; background: #fff; border: 0.4mm solid #d9e0e8; border-radius: 2mm; }
    .qr-frame svg { width: 37mm; height: 37mm; }
    .access-caption { margin-top: 2mm; color: #64748b; font-size: 7pt; text-align: center; }
    .details { width: 100%; margin-top: 6mm; border-collapse: collapse; }
    .details td { padding: 2mm 0; border-bottom: 0.25mm solid #e2e8f0; font-size: 8pt; }
    .details td:first-child { width: 42%; color: #64748b; text-transform: uppercase; letter-spacing: 0.4mm; }
    .details td:last-child { color: #1e293b; font-weight: 700; text-align: right; overflow-wrap: anywhere; }
    .footer { position: absolute; bottom: 0; left: 0; right: 0; padding: 0 8mm 7mm; color: #64748b; font-size: 7pt; text-align: center; }
    .bottom-accent { position: absolute; bottom: 0; left: 0; right: 0; }
    @media screen { .face { margin: 12px auto; box-shadow: 0 3px 20px #0002; } }
  </style>
</head>
<body>
  <section class="face front" aria-label="Recto du badge membre">
    <div class="top-accent"></div>
    <div class="club-brand">${logo}<div class="club-name">${escapeHtml(recipient.club_name)}</div></div>
    <div class="badge-title">${escapeHtml(design.header_text || 'CARTE DE MEMBRE')}</div>
    <div class="member-name">${escapeHtml(recipient.full_name)}</div>
    <div class="member-role">${escapeHtml(recipient.role)}</div>
    <div class="member-grade">${escapeHtml(recipient.belt_grade || 'Membre')}</div>
    ${recipient.license_no ? `<div class="member-number">N° ${escapeHtml(recipient.license_no)}</div>` : ''}
    <div class="status">${memberStatus}</div>
    <div class="footer">${escapeHtml(withStandardFooterText(design.footer_text || 'Membre du club'))}</div>
    <div class="bottom-accent"></div>
  </section>
  <section class="face back" aria-label="Verso du badge membre">
    <div class="top-accent"></div>
    <div class="back-title">${escapeHtml(recipient.club_name)} · Contrôle d’accès</div>
    <div class="back-name">${escapeHtml(recipient.full_name)}</div>
    <div class="qr-frame" aria-label="QR de vérification du membre">${qr}</div>
    <div class="access-caption">Le scan vérifie le statut actuel de l’adhésion.</div>
    <table class="details"><tbody>
      <tr><td>Statut</td><td>${memberStatus}</td></tr>
      <tr><td>Adhésion</td><td>${escapeHtml(formatDate(recipient.joined_at))}</td></tr>
      ${recipient.license_no ? `<tr><td>Licence</td><td>${escapeHtml(recipient.license_no)}</td></tr>` : ''}
    </tbody></table>
    <div class="footer">${escapeHtml(withStandardFooterText(design.footer_text || 'Membre du club'))}</div>
    <div class="bottom-accent"></div>
  </section>
</body>
</html>`;
}

export function printClubMemberBadge(
  design: ClubMemberBadgeDesign,
  recipient: ClubMemberBadgeRecipient,
): boolean {
  const printWindow = window.open('', '_blank');
  if (!printWindow) return false;
  printWindow.document.open();
  printWindow.document.write(generateClubMemberBadgeHTML(design, recipient));
  printWindow.document.close();
  printWindow.focus();
  window.setTimeout(() => {
    if (!printWindow.closed) printWindow.print();
  }, 250);
  return true;
}
