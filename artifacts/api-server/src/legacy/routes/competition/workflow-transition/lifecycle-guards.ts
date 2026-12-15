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
