export type CompetitionRuleDiscipline = 'Kyorugi' | 'Poomsae';
export type PoomsaePerformance = 'recognized' | 'freestyle';

export interface KyorugiRuleSet {
  points: {
    punch: number;
    bodyKick: number;
    headKick: number;
    turningBodyKick: number;
    turningHeadKick: number;
  };
  timing: {
    rounds: number;
    roundSeconds: number;
    breakSeconds: number;
    goldenRoundSeconds: number;
    bestOfThreeGoldenRound: boolean;
  };
  penalties: {
    standardGamJeomPoints: number;
    lastTenSecondsSpecialGamJeomPoints: number;
    disqualificationAtGamJeom: number;
    pointGap: number;
    pointGapExcludedFrom: string[];
  };
  eligibility: {
    ageBasis: 'event_year';
    weightClassSource: 'event_profile';
  };
  bestOfThreeTieBreakOrder: string[];
}

export const LATE_SPECIAL_GAMJEOM_REASONS = [
  { value: 'boundary_crossing', label: 'Franchissement de la ligne de limite' },
  { value: 'falling_down', label: 'Chute' },
  { value: 'running_away_or_avoiding', label: 'Fuite ou évitement' },
] as const;

export type LateSpecialGamJeomReason = typeof LATE_SPECIAL_GAMJEOM_REASONS[number]['value'];

export interface LateSpecialGamJeomEntry {
  id: string;
  side: 'red' | 'blue';
  reason: LateSpecialGamJeomReason;
  timeRemainingSeconds: number;
  awardedPoints: number;
}

export interface PoomsaeRuleSet {
  scoring: Record<PoomsaePerformance, {
    components: {
      technique: number;
      accuracy: number;
      presentation: number;
    };
    deductions: 'subtract';
  }>;
  judges: {
    allowedPanelSizes: number[];
    dropHighest: number;
    dropLowest: number;
    trimEachComponentSeparately: boolean;
  };
  age: {
    basis: 'event_year';
    cadet: { min: number; max: number };
    junior: { min: number; max: number };
    seniorFrom: number;
  };
}

export interface CompetitionRuleSnapshot {
  provider: 'World Taekwondo';
  discipline: CompetitionRuleDiscipline;
  matchFormat?: 'standard' | 'best_of_three';
  version: string;
  effectiveOn: string;
  sourceUrl: string;
  amendmentUrl: string;
  rules: KyorugiRuleSet | PoomsaeRuleSet;
}

export interface RuleProfileRecord {
  id: string;
  discipline: CompetitionRuleDiscipline;
  version: string;
  effective_on: string;
  source_url: string;
  amendment_url: string;
  rules: KyorugiRuleSet | PoomsaeRuleSet;
  status: 'draft' | 'active' | 'superseded';
  last_checked_at: string | null;
}

export const WT_RULE_PROFILE_SEEDS: Omit<RuleProfileRecord, 'id' | 'last_checked_at'>[] = [
  {
    discipline: 'Kyorugi',
    version: 'WT Kyorugi — 1 novembre 2026',
    effective_on: '2026-11-01',
    source_url: 'https://www.worldtaekwondo.org/upload/files/2026/10/6ecc9dfe-6442-4460-91d4-8314b349a156.pdf',
    amendment_url: 'https://www.worldtaekwondo.org/upload/files/2026/10/45f16f3f-93f6-4c4a-b368-12bafe7abab2.pdf',
    status: 'active',
    rules: {
      points: {
        punch: 1,
        bodyKick: 2,
        headKick: 3,
        turningBodyKick: 4,
        turningHeadKick: 6,
      },
      timing: {
        rounds: 3,
        roundSeconds: 120,
        breakSeconds: 60,
        goldenRoundSeconds: 60,
        bestOfThreeGoldenRound: false,
      },
      penalties: {
        standardGamJeomPoints: 1,
        lastTenSecondsSpecialGamJeomPoints: 2,
        disqualificationAtGamJeom: 10,
        pointGap: 15,
        pointGapExcludedFrom: ['senior semi-final', 'senior final'],
      },
      eligibility: {
        ageBasis: 'event_year',
        weightClassSource: 'event_profile',
      },
      bestOfThreeTieBreakOrder: [
        'round victories',
        'turning-kick points',
        'first PSS score excluding Gam-jeom',
        'number of PSS hits when no points were scored',
        'first PSS hit',
        'judges, referee, or video review according to the event jury',
      ],
    },
  },
  {
    discipline: 'Poomsae',
    version: 'WT Poomsae — 30 septembre 2024',
    effective_on: '2024-09-30',
    source_url: 'https://www.worldtaekwondo.org/att_file/documents/Poomsae%20Competition%20Rules%20and%20Interpretation%20%28In%20force%20as%20of%20September%2030%202024%29.pdf',
    amendment_url: 'https://www.worldtaekwondo.org/att_file/documents/Amendment%20Proposal%20to%20the%20Poomsae%20Competition%20Rules%20and%20Interpretation%20%2830%20September%2C%202024%29_v2.pdf',
    status: 'active',
    rules: {
      scoring: {
        recognized: {
          components: { technique: 0, accuracy: 4, presentation: 6 },
          deductions: 'subtract',
        },
        freestyle: {
          components: { technique: 6, accuracy: 0, presentation: 4 },
          deductions: 'subtract',
        },
      },
      judges: {
        allowedPanelSizes: [5, 7],
        dropHighest: 1,
        dropLowest: 1,
        trimEachComponentSeparately: true,
      },
      age: {
        basis: 'event_year',
        cadet: { min: 12, max: 14 },
        junior: { min: 15, max: 17 },
        seniorFrom: 18,
      },
    },
  },
];

export function eventYearAge(dateOfBirth: string | null | undefined, eventDate: string | null | undefined): number | null {
  if (!dateOfBirth || !eventDate) return null;
  const birthYear = Number(dateOfBirth.slice(0, 4));
  const eventYear = Number(eventDate.slice(0, 4));
  if (!Number.isInteger(birthYear) || !Number.isInteger(eventYear) || birthYear < 1900 || eventYear < birthYear) return null;
  return eventYear - birthYear;
}

export function ageMatchesRange(age: number | null, min: number | null, max: number | null): boolean {
  if (age === null) return false;
  return (min === null || age >= min) && (max === null || age <= max);
}

export function poomsaeScoringLimits(rules: PoomsaeRuleSet, performance: PoomsaePerformance) {
  return rules.scoring[performance].components;
}

export function calculatePoomsaeScore(
  values: { technique: number; accuracy: number; presentation: number; deductions: number },
  rules: PoomsaeRuleSet,
  performance: PoomsaePerformance,
): number {
  const limits = poomsaeScoringLimits(rules, performance);
  const bounded = (value: number, max: number) => Math.min(max, Math.max(0, Number.isFinite(value) ? value : 0));
  return Math.max(0, Number((
    bounded(values.technique, limits.technique)
    + bounded(values.accuracy, limits.accuracy)
    + bounded(values.presentation, limits.presentation)
    - Math.max(0, values.deductions)
  ).toFixed(2)));
}

export function calculateKyorugiTechnicalScore(
  strikes: { punch: number; bodyKick: number; headKick: number; turningBodyKick: number; turningHeadKick: number },
  rules: KyorugiRuleSet,
): number {
  return strikes.punch * rules.points.punch
    + strikes.bodyKick * rules.points.bodyKick
    + strikes.headKick * rules.points.headKick
    + strikes.turningBodyKick * rules.points.turningBodyKick
    + strikes.turningHeadKick * rules.points.turningHeadKick;
}

export function gamJeomAwardPoints(rules: KyorugiRuleSet, inLastTenSeconds: boolean, specialLateConduct: boolean): number {
  return inLastTenSeconds && specialLateConduct
    ? rules.penalties.lastTenSecondsSpecialGamJeomPoints
    : rules.penalties.standardGamJeomPoints;
}

export function isKyorugiLastTenSeconds(timeRemainingSeconds: number): boolean {
  return Number.isFinite(timeRemainingSeconds)
    && timeRemainingSeconds > 0
    && timeRemainingSeconds <= 10;
}

export function totalGamJeomAwardPoints(
  rules: KyorugiRuleSet,
  gamJeomCount: number,
  specialLateGamJeomCount: number,
): number {
  const total = Math.max(0, Math.floor(Number.isFinite(gamJeomCount) ? gamJeomCount : 0));
  const special = Math.min(
    total,
    Math.max(0, Math.floor(Number.isFinite(specialLateGamJeomCount) ? specialLateGamJeomCount : 0)),
  );
  return (total - special) * rules.penalties.standardGamJeomPoints
    + special * rules.penalties.lastTenSecondsSpecialGamJeomPoints;
}

export function gamJeomAwardPointsForEntries(
  rules: KyorugiRuleSet,
  gamJeomCount: number,
  specialEntries: readonly LateSpecialGamJeomEntry[],
): number {
  const total = Math.max(0, Math.floor(Number.isFinite(gamJeomCount) ? gamJeomCount : 0));
  const applicable = specialEntries.slice(0, total);
  return (total - applicable.length) * rules.penalties.standardGamJeomPoints
    + applicable.reduce((sum, entry) => sum + Math.max(0, Number.isFinite(entry.awardedPoints) ? entry.awardedPoints : rules.penalties.lastTenSecondsSpecialGamJeomPoints), 0);
}

export function effectiveKyorugiScore(rawScore: number, awardedGamJeomPoints: number): number {
  return rawScore + awardedGamJeomPoints;
}

export function kyorugiPointGapApplies(
  gap: number,
  categoryName: string | null | undefined,
  roundName: string | null | undefined,
  rules: KyorugiRuleSet,
): boolean {
  if (gap < rules.penalties.pointGap) return false;
  const isSeniorCategory = /senior/i.test(categoryName ?? '');
  const isSemiFinalOrFinal = /(semi[\s-]?final|finale?)/i.test(roundName ?? '');
  return !(isSeniorCategory && isSemiFinalOrFinal
    && rules.penalties.pointGapExcludedFrom.some(rule => /senior/i.test(rule)));
}

export function snapshotFromRuleProfile(profile: RuleProfileRecord): CompetitionRuleSnapshot {
  return {
    provider: 'World Taekwondo',
    discipline: profile.discipline,
    version: profile.version,
    effectiveOn: profile.effective_on,
    sourceUrl: profile.source_url,
    amendmentUrl: profile.amendment_url,
    rules: profile.rules,
  };
}

export function isCompetitionRuleSnapshot(value: unknown): value is CompetitionRuleSnapshot {
  if (!value || typeof value !== 'object') return false;
  const snapshot = value as Partial<CompetitionRuleSnapshot>;
  return snapshot.provider === 'World Taekwondo'
    && (snapshot.discipline === 'Kyorugi' || snapshot.discipline === 'Poomsae')
    && typeof snapshot.version === 'string'
    && typeof snapshot.effectiveOn === 'string'
    && !!snapshot.rules
    && typeof snapshot.rules === 'object';
}

export function kyorugiRuleSet(snapshot: CompetitionRuleSnapshot | null): KyorugiRuleSet {
  if (snapshot?.discipline === 'Kyorugi') return snapshot.rules as KyorugiRuleSet;
  return WT_RULE_PROFILE_SEEDS.find(profile => profile.discipline === 'Kyorugi')!.rules as KyorugiRuleSet;
}
