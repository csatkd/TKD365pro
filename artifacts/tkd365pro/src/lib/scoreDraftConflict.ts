export interface ScoreDraftServerVersion {
  updatedAt: string | null;
}

export function hasScoreDraftConflict(
  currentServerScore: ScoreDraftServerVersion | null,
  savedBaselineUpdatedAt: string | null,
): boolean {
  if (!currentServerScore) return savedBaselineUpdatedAt !== null;
  return currentServerScore.updatedAt !== savedBaselineUpdatedAt;
}
