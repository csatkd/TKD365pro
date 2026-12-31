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
