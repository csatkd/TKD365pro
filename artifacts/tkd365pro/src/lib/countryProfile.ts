export const COUNTRY_PROFILE = {
  code: 'CI',
  name: 'Côte d’Ivoire',
  locale: 'fr-CI',
  timeZone: 'Africa/Abidjan',
  callingCode: '+225',
  currencyCode: 'XOF',
  currencyLabel: 'FCFA',
  federation: {
    name: 'Fédération Ivoirienne de Taekwondo',
    acronym: 'FITKD',
    website: 'https://fitkd.ci/',
    email: 'fitkd@aviso.ci',
    phone: '+225 27 22 300 481',
    address:
      'Centre Sportif, Culturel et des TIC Ivoiro-Coréen Alassane Ouattara, Abidjan',
  },
  sources: {
    federation: 'https://fitkd.ci/',
    localities:
      'https://tresor.gouv.ci/tres/wp-content/uploads/2026/01/LISTE-DES-COLLECTIVITES-TERRITORIALES.pdf',
    localitiesVerifiedAt: '2026-12-15',
  },
} as const;

export function formatDateCI(
  value: Date | string | number,
  options?: Intl.DateTimeFormatOptions,
): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '—';

  return new Intl.DateTimeFormat(COUNTRY_PROFILE.locale, {
    timeZone: COUNTRY_PROFILE.timeZone,
    ...options,
  }).format(date);
}

export function formatNumberCI(value: number): string {
  return new Intl.NumberFormat(COUNTRY_PROFILE.locale).format(value);
}

export function formatCurrencyXOF(value: number | string | null | undefined): string {
  if (value === null || value === undefined || value === '') return '—';
  const amount = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(amount)) return '—';
  return `${formatNumberCI(Math.round(amount))} ${COUNTRY_PROFILE.currencyLabel}`;
}

export const IVORIAN_PHONE_PLACEHOLDER = `${COUNTRY_PROFILE.callingCode} XX XX XX XX XX`;
