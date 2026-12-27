'use client';
import { useEffect, useState } from 'react';
import { inspectCompetitionLocalQueues, OFFLINE_QUEUE_KINDS, offlineQueueKey, OFFLINE_QUEUE_CHANGED_EVENT, type OfflineQueueChangedDetail } from '@/lib/offlineQueueIntegrity';
import {
  advanceLocalIntegrity, sameIntegrityScope, type IntegrityScope, type LocalIntegrityState,
} from '@/lib/competitionReleaseIntegrity';

/** Device-level caution only, not proof that all other operators have synced. */
export function useCompetitionLocalIntegrity(scope: IntegrityScope | null) {
  const ownerId = scope?.ownerId;
  const competitionId = scope?.competitionId;
  const [state, setState] = useState<LocalIntegrityState | null>(null);
  useEffect(() => {
    if (!ownerId || !competitionId) { setState(null); return; }
    let alive = true;
    const inspect = (invalidate = false) => {
      const reading = inspectCompetitionLocalQueues(ownerId, competitionId);
      const at = Date.now();
      const online = navigator.onLine;
      if (alive) setState(previous => advanceLocalIntegrity(previous, reading, at, online, invalidate));
    };
    const onStorage = (event: StorageEvent) => {
      // All five current-account keys may include this competition. Invalidate
      // even if a fast sync cleared the entry before the listener read it.
      if (event.key === null || OFFLINE_QUEUE_KINDS.some(kind => event.key === offlineQueueKey(kind, ownerId))) inspect(true);
    };
    const onQueueChanged = (event: Event) => {
      const detail = (event as CustomEvent<OfflineQueueChangedDetail>).detail;
      if (detail?.ownerId === ownerId && OFFLINE_QUEUE_KINDS.includes(detail.kind)) inspect(true);
    };
    const onNetworkChange = () => inspect(true);
    const onFocus = () => inspect();
    inspect(true);
    const interval = window.setInterval(onFocus, 5000);
    window.addEventListener('storage', onStorage);
    window.addEventListener(OFFLINE_QUEUE_CHANGED_EVENT, onQueueChanged);
    window.addEventListener('focus', onFocus);
    window.addEventListener('online', onNetworkChange);
    window.addEventListener('offline', onNetworkChange);
    return () => {
      alive = false;
      window.clearInterval(interval);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(OFFLINE_QUEUE_CHANGED_EVENT, onQueueChanged);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('online', onNetworkChange);
      window.removeEventListener('offline', onNetworkChange);
    };
  }, [ownerId, competitionId]);
  return state && sameIntegrityScope(state, scope) ? state : null;
}
