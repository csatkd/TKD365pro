export interface FinalResultCategory {
  category_name: string | null;
  event_type: string | null;
  final_rank: number | null;
  medal: string | null;
}

export interface CategoryWinnerCheck {
  passed: boolean;
  categoryCount: number;
  incompleteCategoryCount: number;
}

/**
 * Every represented event/category needs an explicit first-place gold result.
 * An empty result set is not publishable and query failures must be handled by
 * the caller as failed checks rather than converted to an empty array.
 */
export function evaluateCategoryWinners(results: FinalResultCategory[]): CategoryWinnerCheck {
  const categories = new Map<string, boolean>();
  for (const result of results) {
    const key = `${result.event_type ?? ''}__${result.category_name ?? ''}`;
    categories.set(
      key,
      categories.get(key) === true || (result.final_rank === 1 && result.medal === 'gold'),
    );
  }

  const incompleteCategoryCount = [...categories.values()].filter((hasWinner) => !hasWinner).length;
  return {
    passed: categories.size > 0 && incompleteCategoryCount === 0,
    categoryCount: categories.size,
    incompleteCategoryCount,
  };
}

export function allPrerequisiteChecksPassed(checks: { passed: boolean }[]): boolean {
  return checks.length === 0 || checks.every((check) => check.passed);
}


export interface StandardFinalResult {
  category_name: string | null;
  event_type: string | null;
  athlete_name?: string | null;
  final_rank: number | null;
  medal: string | null;
}

/**
 * Validate rank/medal coherence for the shared final-results ledger.
 * Taekwondo brackets may award two bronze medals (rank 3); gold and silver
 * must each be unique, and every medal must match its official rank.
 */
export function validateStandardFinalResultRankings(results: StandardFinalResult[]) {
  const categories = new Map<string, StandardFinalResult[]>();
  const issues: string[] = [];
  for (const result of results) {
    const eventType = result.event_type?.trim();
    const categoryName = result.category_name?.trim();
    if (!eventType || !categoryName) {
      issues.push('discipline ou catégorie manquante');
      continue;
    }
    const key = `${eventType}__${categoryName}`;
    const rows = categories.get(key) ?? [];
    rows.push(result);
    categories.set(key, rows);
    if (!Number.isInteger(result.final_rank) || Number(result.final_rank) < 1) {
      issues.push(`${key}: rang invalide`);
    }
    const expectedMedal = result.final_rank === 1 ? 'gold'
      : result.final_rank === 2 ? 'silver'
      : result.final_rank === 3 ? 'bronze'
      : null;
    if (result.medal !== expectedMedal) {
      issues.push(`${key}: médaille incompatible avec le rang`);
    }
  }
  for (const [key, rows] of categories) {
    const gold = rows.filter(row => row.final_rank === 1 && row.medal === 'gold');
    const silver = rows.filter(row => row.final_rank === 2 && row.medal === 'silver');
    const bronze = rows.filter(row => row.final_rank === 3 && row.medal === 'bronze');
    if (gold.length !== 1) issues.push(`${key}: un seul vainqueur-or est requis`);
    if (silver.length > 1) issues.push(`${key}: plusieurs médailles d’argent au même rang`);
    if (bronze.length > 2) issues.push(`${key}: plus de deux médailles de bronze`);
  }
  return { passed: categories.size > 0 && issues.length === 0, categoryCount: categories.size, issues: [...new Set(issues)] };
}


export interface ClubRankingAuditSnapshot {
  metadata: unknown;
  transitioned_at?: string | null;
}

export interface ClubRankingRow {
  club_name: string | null;
  rank_position: number | null;
  gold_medals: number | null;
  silver_medals: number | null;
  bronze_medals: number | null;
  total_points: number | null;
}

/**
 * Compare the latest successful club-ranking audit claim with the persisted
 * leaderboard. Missing, empty, stale-shaped, or internally inconsistent
 * evidence fails closed.
 */
export function validateClubRankingSnapshot(
  audit: ClubRankingAuditSnapshot | null,
  rows: ClubRankingRow[],
) {
  const issues: string[] = [];
  const metadata = audit?.metadata && typeof audit.metadata === 'object' && !Array.isArray(audit.metadata)
    ? audit.metadata as Record<string, unknown>
    : null;
  const claimedCount = metadata?.clubs_count;
  if (!audit || metadata?.action !== 'compute_club_rankings') issues.push('journal de calcul absent ou invalide');
  if (!Number.isInteger(claimedCount) || Number(claimedCount) <= 0) issues.push('nombre de clubs journalisé invalide');
  if (rows.length === 0) issues.push('palmarès des clubs vide');
  if (Number.isInteger(claimedCount) && Number(claimedCount) !== rows.length) {
    issues.push('nombre de clubs journalisé différent du palmarès');
  }
  const names = new Set<string>();
  const ranks = new Set<number>();
  for (const row of rows) {
    const name = row.club_name?.trim();
    if (!name || names.has(name)) issues.push('nom de club manquant ou dupliqué');
    if (name) names.add(name);
    if (!Number.isInteger(row.rank_position) || Number(row.rank_position) < 1 || ranks.has(Number(row.rank_position))) {
      issues.push('rang de club invalide ou dupliqué');
    }
    if (Number.isInteger(row.rank_position)) ranks.add(Number(row.rank_position));
    for (const value of [row.gold_medals, row.silver_medals, row.bronze_medals, row.total_points]) {
      if (!Number.isFinite(value) || Number(value) < 0) issues.push('médaille ou total de points invalide');
    }
  }
  const sortedRanks = [...ranks].sort((a, b) => a - b);
  if (sortedRanks.some((rank, index) => rank !== index + 1)) issues.push('séquence de rangs non continue');
  return { passed: issues.length === 0, claimedCount, actualCount: rows.length, issues: [...new Set(issues)] };
}


export interface RegistrationResultCoverageInput {
  approvedRegistrationKeys: string[];
  finalResultRegistrationKeys: string[];
  unlinkedFinalResultCount?: number;
  readErrors?: string[];
}

/**
 * Validate a server-normalized one-result-per-registration ledger.
 * Callers must build keys from verified foreign keys, never display names.
 * Any ambiguous/unlinked result or read failure blocks publication.
 */
export function validateOptionalRegistrationResultCoverage(input: RegistrationResultCoverageInput) {
  const approved = input.approvedRegistrationKeys ?? [];
  const results = input.finalResultRegistrationKeys ?? [];
  const unlinkedCount = input.unlinkedFinalResultCount ?? 0;
  const readErrorCount = (input.readErrors ?? []).length;

  // A discipline with no approved entries and no final results is not applicable.
  // Any orphan result, unresolved link, or read error still fails closed.
  if (approved.length === 0 && results.length === 0 && unlinkedCount === 0 && readErrorCount === 0) {
    return {
      passed: true,
      approvedCount: 0,
      resultCount: 0,
      missingCount: 0,
      duplicateResultCount: 0,
      unapprovedResultCount: 0,
      unlinkedFinalResultCount: 0,
      readErrorCount: 0,
      issues: [],
    };
  }
  return validateRegistrationResultCoverage(input);
}

export function validateRegistrationResultCoverage(input: RegistrationResultCoverageInput) {
  const issues: string[] = [];
  const approved = input.approvedRegistrationKeys ?? [];
  const results = input.finalResultRegistrationKeys ?? [];
  const approvedSet = new Set<string>();
  const resultCounts = new Map<string, number>();

  for (const key of approved) {
    if (typeof key !== 'string' || !key.trim()) {
      issues.push('clé d’inscription approuvée manquante');
      continue;
    }
    if (approvedSet.has(key)) issues.push('clé d’inscription approuvée dupliquée');
    approvedSet.add(key);
  }

  for (const key of results) {
    if (typeof key !== 'string' || !key.trim()) {
      issues.push('clé de résultat final manquante ou non résolue');
      continue;
    }
    resultCounts.set(key, (resultCounts.get(key) ?? 0) + 1);
  }

  let missingCount = 0;
  let duplicateResultCount = 0;
  let unapprovedResultCount = 0;
  for (const key of approvedSet) {
    const count = resultCounts.get(key) ?? 0;
    if (count === 0) missingCount += 1;
    if (count > 1) duplicateResultCount += 1;
  }
  for (const [key, count] of resultCounts) {
    if (!approvedSet.has(key)) unapprovedResultCount += count;
  }

  if (missingCount > 0) issues.push('inscription approuvée sans résultat définitif');
  if (duplicateResultCount > 0) issues.push('plusieurs résultats définitifs pour une même inscription');
  if (unapprovedResultCount > 0) issues.push('résultat final sans inscription approuvée correspondante');
  if (Number(input.unlinkedFinalResultCount ?? 0) !== 0) issues.push('résultat final impossible à rattacher sans ambiguïté');
  if ((input.readErrors ?? []).length > 0) issues.push('lecture des inscriptions ou résultats en erreur');

  return {
    passed: issues.length === 0 && approvedSet.size > 0,
    approvedCount: approvedSet.size,
    resultCount: results.length,
    missingCount,
    duplicateResultCount,
    unapprovedResultCount,
    unlinkedFinalResultCount: input.unlinkedFinalResultCount ?? 0,
    readErrorCount: (input.readErrors ?? []).length,
    issues: [...new Set(issues)],
  };
}
