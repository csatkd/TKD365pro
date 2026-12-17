import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QRCodeSVG } from 'qrcode.react';
import { COUNTRY_PROFILE } from '@/lib/countryProfile';

export type CredentialDocumentType = 'accreditation' | 'badge' | 'certificate' | 'license';

export interface CredentialDocumentTemplate {
  id?: string;
  name: string;
  template_type: CredentialDocumentType;
  format: 'A6' | 'A4';
  background_color: string;
  accent_color: string;
  header_text: string | null;
  footer_text: string | null;
  show_photo: boolean;
  show_qr_code: boolean;
}

export interface CredentialDocumentRecipient {
  id: string;
  full_name: string;
  role: string;
  club: string;
  category: string;
  email: string;
  date: string;
  event: string;
  license_number: string;
  club_id: string | null;
  qr_token?: string;
  discipline?: string | null;
  belt_grade?: string | null;
  gender?: string | null;
  license_status?: string | null;
  valid_until?: string | null;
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
  return /^#[\da-f]{3,8}$/i.test(value) ? value : fallback;
}

function documentLabel(type: CredentialDocumentType): string {
  if (type === 'accreditation') return 'ACCRÉDITATION OFFICIELLE';
  if (type === 'badge') return 'BADGE OFFICIEL';
  if (type === 'license') return 'LICENCE SPORTIVE OFFICIELLE';
  return 'CERTIFICAT OFFICIEL';
}

function formatPrintDate(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? escapeHtml(value)
    : date.toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });
}

function renderCredentialPage(template: CredentialDocumentTemplate, recipient: CredentialDocumentRecipient): string {
  const isA4 = template.format === 'A4';
  const isCertificate = template.template_type === 'certificate';
  const isLicense = template.template_type === 'license';
  const accentColor = safeColor(template.accent_color, '#1e3a5f');
  const backgroundColor = safeColor(template.background_color, '#FFFFFF');
  const qrMarkup = template.show_qr_code && !isCertificate && !isLicense && recipient.qr_token
    ? renderToStaticMarkup(React.createElement(QRCodeSVG, { value: recipient.qr_token, size: 72, level: 'M' }))
    : '';
  const width = isA4 ? '210mm' : '105mm';
  const height = isA4 ? '297mm' : '148mm';
  const details = isLicense
    ? [
        ['Club', recipient.club],
        ['Discipline', recipient.discipline],
        ['Grade', recipient.belt_grade],
        ['Catégorie', recipient.category],
        ['Genre', recipient.gender === 'M' ? 'Masculin' : recipient.gender === 'F' ? 'Féminin' : recipient.gender],
        ['Émise le', recipient.date],
        ['Valide jusqu’au', formatPrintDate(recipient.valid_until)],
        ['Statut', recipient.license_status],
      ]
    : [
        ['Club', recipient.club],
        [isCertificate ? 'Événement' : 'Catégorie', isCertificate ? recipient.event : recipient.category],
        ...(isCertificate ? [['Date', recipient.date] as [string, string]] : []),
      ];
  const detailRows = details
    .filter(([, value]) => Boolean(value && value !== '—'))
    .map(([label, value]) => `<tr><td>${escapeHtml(label)}</td><td>${escapeHtml(value)}</td></tr>`)
    .join('');

  return `<section class="credential-page">
  <div class="accent-bar"></div>
  <div class="header">
    <div class="org-badge">TKD</div>
    <div class="org-name">${escapeHtml(template.header_text || COUNTRY_PROFILE.federation.name)}</div>
    <div class="doc-type">${documentLabel(template.template_type)}</div>
  </div>
  <div class="content">
    ${template.show_photo ? '<div class="photo-box" aria-label="Photo du titulaire">👤</div>' : ''}
    <div class="identity">
      <div class="name">${escapeHtml(recipient.full_name)}</div>
      <span class="role-badge">${escapeHtml(recipient.role)}</span>
    </div>
    ${isLicense ? `<div class="license-number">N° ${escapeHtml(recipient.license_number)}</div>` : ''}
    <table class="details">${detailRows}
      ${!isLicense ? `<tr><td>N° Licence</td><td>${escapeHtml(recipient.license_number)}</td></tr>` : ''}
    </table>
    ${isCertificate ? `<div class="cert-text">Certifie que la personne susmentionnée a participé à un événement officiel de ${escapeHtml(COUNTRY_PROFILE.federation.name)}.</div>` : ''}
    ${qrMarkup ? `<div class="qr-box" aria-label="QR de vérification">${qrMarkup}</div>` : ''}
  </div>
  <div class="footer">
    ${isCertificate ? '<div class="sig-row"><div class="sig-item"><div class="sig-line"></div><div class="sig-label">Président</div></div><div class="sig-item"><div class="sig-line"></div><div class="sig-label">Secrétaire Général</div></div></div>' : ''}
    <div class="footer-text">${escapeHtml(template.footer_text || 'Document officiel — Non transférable')}</div>
    <div class="accent-bar"></div>
  </div>
</section>`;
}

function credentialStyles(template: CredentialDocumentTemplate): string {
  const isA4 = template.format === 'A4';
  const accentColor = safeColor(template.accent_color, '#1e3a5f');
  const backgroundColor = safeColor(template.background_color, '#FFFFFF');
  const width = isA4 ? '210mm' : '105mm';
  const height = isA4 ? '297mm' : '148mm';

  return `
    @page { size: ${width} ${height}; margin: 0; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    html, body { margin: 0; padding: 0; font-family: Georgia, serif; }
    .credential-page { position: relative; width: ${width}; height: ${height}; overflow: hidden; background: ${backgroundColor}; page-break-after: always; }
    .credential-page:last-child { page-break-after: auto; }
    .accent-bar { height: ${isA4 ? '8px' : '5px'}; background: ${accentColor}; width: 100%; }
    .header { padding: ${isA4 ? '20px 30px 15px' : '12px 20px 10px'}; text-align: center; border-bottom: 1px solid ${accentColor}33; }
    .org-badge { width: ${isA4 ? '40px' : '28px'}; height: ${isA4 ? '40px' : '28px'}; border-radius: 50%; background: ${accentColor}; color: white; display: inline-flex; align-items: center; justify-content: center; font-size: ${isA4 ? '11px' : '8px'}; font-weight: bold; margin-bottom: 6px; }
    .org-name { font-size: ${isA4 ? '11px' : '8px'}; font-weight: bold; text-transform: uppercase; letter-spacing: 2px; color: ${accentColor}; }
    .doc-type { font-size: ${isA4 ? '9px' : '7px'}; text-transform: uppercase; letter-spacing: 2px; color: #6b7280; margin-top: 4px; }
    .content { padding: ${isA4 ? '30px' : '16px'}; display: flex; flex-direction: column; align-items: center; gap: ${isA4 ? '16px' : '10px'}; }
    .photo-box { width: ${isA4 ? '90px' : '60px'}; height: ${isA4 ? '110px' : '75px'}; border: 2px solid ${accentColor}; border-radius: 8px; background: #f3f4f6; display: flex; align-items: center; justify-content: center; color: #9ca3af; font-size: ${isA4 ? '32px' : '22px'}; }
    .identity { text-align: center; }
    .name { font-size: ${isA4 ? '22px' : '14px'}; font-weight: bold; color: #111827; text-align: center; }
    .role-badge { background: ${accentColor}; color: white; padding: ${isA4 ? '4px 14px' : '2px 10px'}; border-radius: 20px; font-size: ${isA4 ? '10px' : '8px'}; font-weight: bold; text-transform: uppercase; letter-spacing: 1px; margin-top: 4px; display: inline-block; }
    .license-number { font-size: ${isA4 ? '12px' : '9px'}; font-weight: bold; color: ${accentColor}; }
    .details { width: 100%; border-collapse: collapse; margin-top: ${isA4 ? '12px' : '6px'}; }
    .details td { padding: ${isA4 ? '6px 0' : '3px 0'}; font-size: ${isA4 ? '10px' : '8px'}; border-bottom: 1px solid #e5e7eb; }
    .details td:first-child { color: #6b7280; text-transform: uppercase; letter-spacing: 1px; width: 40%; }
    .details td:last-child { font-weight: 600; color: #374151; text-align: right; }
    .cert-text { font-size: ${isA4 ? '11px' : '9px'}; color: #6b7280; font-style: italic; text-align: center; line-height: 1.6; padding: 0 20px; margin-top: 8px; }
    .qr-box { width: 76px; height: 76px; background: #fff; display: flex; align-items: center; justify-content: center; }
    .qr-box svg { width: 72px; height: 72px; }
    .footer { position: absolute; bottom: 0; left: 0; right: 0; }
    .sig-row { display: flex; justify-content: space-around; padding: ${isA4 ? '0 30px 12px' : '0 16px 8px'}; }
    .sig-item { text-align: center; }
    .sig-line { width: ${isA4 ? '80px' : '50px'}; border-bottom: 1px solid #9ca3af; margin: 0 auto 4px; }
    .sig-label { font-size: ${isA4 ? '8px' : '7px'}; color: #6b7280; }
    .footer-text { text-align: center; font-size: ${isA4 ? '8px' : '7px'}; color: #6b7280; padding: ${isA4 ? '0 8px 8px' : '0 4px 4px'}; }
    @media screen { .credential-page { margin: 12px auto; box-shadow: 0 2px 16px #0002; } }
  `;
}

export function generateCredentialHTML(
  template: CredentialDocumentTemplate,
  recipient: CredentialDocumentRecipient,
): string {
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"><title>${escapeHtml(template.name)} — ${escapeHtml(recipient.full_name)}</title><style>${credentialStyles(template)}</style></head><body>${renderCredentialPage(template, recipient)}</body></html>`;
}

export function generateCredentialBatchHTML(
  template: CredentialDocumentTemplate,
  recipients: CredentialDocumentRecipient[],
): string {
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"><title>${escapeHtml(template.name)} — ${recipients.length} documents</title><style>${credentialStyles(template)}</style></head><body>${recipients.map((recipient) => renderCredentialPage(template, recipient)).join('')}</body></html>`;
}

export function printCredentialDocument(
  template: CredentialDocumentTemplate,
  recipient: CredentialDocumentRecipient,
): boolean {
  const printWindow = window.open('', '_blank');
  if (!printWindow) return false;
  printWindow.document.open();
  printWindow.document.write(generateCredentialHTML(template, recipient));
  printWindow.document.close();
  printWindow.focus();
  window.setTimeout(() => {
    if (!printWindow.closed) printWindow.print();
  }, 250);
  return true;
}
