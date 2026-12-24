export interface PairingScoreSnapshot {
  pairingId: string;
  status: string | null;
  winnerName: string | null;
  scoreRed: string | null;
  scoreBlue: string | null;
  athleteRed: string | null;
  athleteBlue: string | null;
}

export interface PairingScoreSnapshotSource {
  id: string;
  status?: string | null;
  winner_name?: string | null;
  score_red?: string | null;
  score_blue?: string | null;
  athlete_red?: string | null;
  athlete_blue?: string | null;
}

export function snapshotPairingForScoreDraft(
  pairing: PairingScoreSnapshotSource | null,
): PairingScoreSnapshot | null {
  if (!pairing) return null;
  return {
    pairingId: pairing.id,
    status: pairing.status ?? null,
    winnerName: pairing.winner_name ?? null,
    scoreRed: pairing.score_red ?? null,
    scoreBlue: pairing.score_blue ?? null,
    athleteRed: pairing.athlete_red ?? null,
    athleteBlue: pairing.athlete_blue ?? null,
  };
}

export function hasPairingScoreConflict(
  savedBaseline: PairingScoreSnapshot | null,
  currentPairing: PairingScoreSnapshot | null,
): boolean {
  if (!savedBaseline) return currentPairing !== null;
  if (!currentPairing) return true;
  return savedBaseline.pairingId !== currentPairing.pairingId
    || savedBaseline.status !== currentPairing.status
    || savedBaseline.winnerName !== currentPairing.winnerName
    || savedBaseline.scoreRed !== currentPairing.scoreRed
    || savedBaseline.scoreBlue !== currentPairing.scoreBlue
    || savedBaseline.athleteRed !== currentPairing.athleteRed
    || savedBaseline.athleteBlue !== currentPairing.athleteBlue;
}
