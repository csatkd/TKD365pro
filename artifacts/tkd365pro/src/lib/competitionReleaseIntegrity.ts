import type { CompetitionLocalQueueInspection } from './offlineQueueIntegrity';

export type IntegrityScope = { ownerId: string; competitionId: string };
export type LocalIntegrityState = CompetitionLocalQueueInspection & {
  /** A server read must have STARTED no earlier than this observation. */
  clearSince: number | null;
  checkedAt: number;
  online: boolean;
};
export type IntegrityVerdict = 'checking' | 'offline' | 'unavailable' | 'open' | 'awaiting-server' | 'ready';

export function sameIntegrityScope(a: IntegrityScope | null, b: IntegrityScope | null) {
  return Boolean(a && b && a.ownerId && a.competitionId && a.ownerId === b.ownerId && a.competitionId === b.competitionId);
}

export function advanceLocalIntegrity(
  previous: LocalIntegrityState | null, inspection: CompetitionLocalQueueInspection,
  checkedAt: number, online: boolean, invalidate = false,
): LocalIntegrityState {
  const previousClear = previous !== null && sameIntegrityScope(previous, inspection)
    && previous.status === 'clear' && previous.online
    && previous.clearSince !== null && previous.checkedAt <= checkedAt && !invalidate;
  return {
    ...inspection, checkedAt, online,
    clearSince: inspection.status === 'clear' && online
      ? previousClear ? previous!.clearSince : checkedAt
      : null,
  };
}

/** Fail closed when the current browser's local actions cannot be reconciled
 * with a server read initiated after the last observed clear checkpoint. */
export function competitionIntegrityVerdict(
  scope: IntegrityScope | null, local: LocalIntegrityState | null,
  readStartedAt: number | null | undefined,
): IntegrityVerdict {
  if (!scope || !local || !sameIntegrityScope(scope, local)) return 'checking';
  if (!local.online) return 'offline';
  if (local.status === 'unavailable') return 'unavailable';
  if (local.status === 'open') return 'open';
  if (!Number.isFinite(local.clearSince) || typeof readStartedAt !== 'number'
    || !Number.isFinite(readStartedAt) || readStartedAt < local.clearSince!) return 'awaiting-server';
  return 'ready';
}

export function integrityMessage(verdict: IntegrityVerdict, local: LocalIntegrityState | null) {
  switch (verdict) {
    case 'checking': return 'Vérification des files locales en cours.';
    case 'offline': return 'Appareil hors ligne : un nouveau relevé serveur est nécessaire après reconnexion.';
    case 'unavailable': return 'Une ou plusieurs files locales sont illisibles. Leur contenu est conservé ; vérifiez le centre hors ligne.';
    case 'open': {
      const n = local ? Object.values(local.counts).reduce((sum, count) => sum + count, 0) : 0;
      return n + ' action(s) locale(s) non résolue(s) pour cette compétition. Vérifiez leur synchronisation ou les conflits.';
    }
    case 'awaiting-server': return 'Files locales lisibles, sans action ouverte détectée pour cette compétition. Un nouveau relevé serveur doit commencer après leur vérification.';
    case 'ready': return 'Aucune action locale ouverte détectée sur cet appareil pour cette compétition ; relevé serveur postérieur à la vérification.';
  }
}

/** The server's blocking result is never downgraded by a clear device. */
export function gatePrecompetitionDecision(serverDecision: 'go' | 'no-go' | null, verdict: IntegrityVerdict) {
  return serverDecision === 'go' && verdict !== 'ready' ? 'no-go' : serverDecision;
}
