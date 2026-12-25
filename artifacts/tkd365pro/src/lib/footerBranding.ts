export function getStandardFooterText(year = new Date().getFullYear()): string {
  return `TKD365 pro · Un produit CSA sarl · © ${year} — Tous droits réservés`;
}

export function withStandardFooterText(
  specificText?: string | null,
  year = new Date().getFullYear(),
): string {
  const standardText = getStandardFooterText(year);
  const specific = specificText
    ?.trim()
    .replace(/^TKD365\s*pro\b\s*/i, '')
    .replace(/^[·|—–-]\s*/, '')
    .replace(/\s*[·|—–-]\s*©\s*\d{4}\s*(?:—|-)\s*Tous droits réservés\.?$/i, '')
    .trim();

  return specific ? `${standardText} · ${specific}` : standardText;
}
