import { useEffect, useState } from 'react';

const SEASON_TIME_ZONE = 'Africa/Abidjan';

export const LEGACY_SEASON_ARCHIVE_KEYS = ['2025-2026', '2024-2025', '2023-2024', '2022-2023'] as const;

export function getCurrentSeasonYear(date = new Date()): number {
  return Number(new Intl.DateTimeFormat('en', {
    timeZone: SEASON_TIME_ZONE,
    year: 'numeric',
  }).format(date));
}

export function getAnnualSeasonBounds(seasonYear: string | number) {
  const year = Number(seasonYear);
  if (!Number.isInteger(year) || year < 1900 || year > 9999) {
    throw new Error(`Année de saison invalide : ${seasonYear}`);
  }

  return {
    startDate: `${year}-01-01`,
    endDate: `${year}-12-31`,
  };
}

export function getAnnualSeasonOptions(currentYear = getCurrentSeasonYear(), count = 6): string[] {
  return Array.from({ length: count }, (_, index) => String(currentYear - index));
}

export function getAnnualSeasonLabel(seasonYear: string | number): string {
  getAnnualSeasonBounds(seasonYear);
  const year = String(seasonYear);
  return `Saison ${year} (01/01/${year} – 31/12/${year})`;
}

export function getSeasonOptionLabel(season: string): string {
  return /^\d{4}-\d{4}$/.test(season)
    ? `Archive historique · ${season}`
    : getAnnualSeasonLabel(season);
}

export function getSeasonYearForDate(value: string | Date): string {
  if (value instanceof Date) return String(getCurrentSeasonYear(value));

  const datePrefix = value.match(/^(\d{4})-\d{2}-\d{2}$/);
  if (datePrefix) return datePrefix[1];

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error(`Date de compétition invalide : ${value}`);
  }
  return String(parsed.getFullYear());
}

/**
 * Keeps the current year fresh for long-lived tabs and recalculates when the
 * app becomes visible again after a device sleeps or crosses New Year.
 */
export function useCurrentSeasonYear(): number {
  const [year, setYear] = useState(getCurrentSeasonYear);

  useEffect(() => {
    const refresh = () => setYear(getCurrentSeasonYear());
    const nextYear = new Date(Date.UTC(year + 1, 0, 1, 0, 0, 1));
    const timeout = window.setTimeout(refresh, Math.max(1_000, nextYear.getTime() - Date.now()));

    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearTimeout(timeout);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [year]);

  return year;
}
