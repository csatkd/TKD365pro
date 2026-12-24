import { useLayoutEffect, useState } from 'react';
import {
  deleteScoreDraft,
  readScoreDraft,
  saveScoreDraft,
  type ScoreDraftScope,
  type StoredScoreDraft,
} from '@/lib/scoreDraftStore';

export type ScoreDraftRecovery<T> =
  | { status: 'none' }
  | { status: 'available'; draft: StoredScoreDraft<T> }
  | { status: 'error'; message: string };

function scopeKey(scope: ScoreDraftScope | null): string {
  if (!scope) return '';
  return JSON.stringify([
    scope.userId,
    scope.competitionId,
    scope.slotId,
    scope.discipline,
  ]);
}

function readRecovery<T>(scope: ScoreDraftScope | null): ScoreDraftRecovery<T> {
  if (!scope) return { status: 'none' };
  try {
    const draft = readScoreDraft<T>(scope);
    return draft ? { status: 'available', draft } : { status: 'none' };
  } catch (error) {
    return {
      status: 'error',
      message: error instanceof Error ? error.message : 'Impossible de lire le brouillon local.',
    };
  }
}

export function useScoreDraft<T>(
  scope: ScoreDraftScope | null,
  value: T,
  isDirty: boolean,
) {
  const activeScopeKey = scopeKey(scope);
  const [recoveryState, setRecoveryState] = useState(() => ({
    scopeKey: activeScopeKey,
    recovery: readRecovery<T>(scope),
  }));
  const [persistedState, setPersistedState] = useState(() => ({
    scopeKey: activeScopeKey,
    value: recoveryState.recovery.status === 'available',
  }));
  const scopeReady = recoveryState.scopeKey === activeScopeKey;
  const recovery: ScoreDraftRecovery<T> = scopeReady ? recoveryState.recovery : { status: 'none' };
  const isPersisted = persistedState.scopeKey === activeScopeKey && persistedState.value;
  const [storageError, setStorageError] = useState('');

  useLayoutEffect(() => {
    if (scopeReady) return;
    const nextRecovery = readRecovery<T>(scope);
    setRecoveryState({ scopeKey: activeScopeKey, recovery: nextRecovery });
    setPersistedState({
      scopeKey: activeScopeKey,
      value: nextRecovery.status === 'available',
    });
    setStorageError('');
  }, [activeScopeKey, scopeReady]);

  useLayoutEffect(() => {
    if (!scope || !scopeReady || !isDirty || recovery.status !== 'none') return;
    try {
      saveScoreDraft(scope, value);
      setPersistedState({ scopeKey: activeScopeKey, value: true });
      setStorageError('');
    } catch (error) {
      setPersistedState({ scopeKey: activeScopeKey, value: false });
      setStorageError(error instanceof Error ? error.message : 'Le brouillon n’a pas pu être conservé.');
    }
  }, [
    activeScopeKey,
    scope?.userId,
    scope?.competitionId,
    scope?.slotId,
    scope?.discipline,
    scope?.tatamiNumber,
    scope?.tatamiLabel,
    scope?.judgeNumber,
    scope?.categoryName,
    scope?.roundName,
    scope?.matchId,
    scopeReady,
    value,
    isDirty,
    recovery.status,
  ]);

  const markRestored = () => {
    setRecoveryState({ scopeKey: activeScopeKey, recovery: { status: 'none' } });
    setPersistedState({ scopeKey: activeScopeKey, value: true });
    setStorageError('');
  };

  const discard = (): boolean => {
    if (!scope) return false;
    try {
      deleteScoreDraft(scope);
      setRecoveryState({ scopeKey: activeScopeKey, recovery: { status: 'none' } });
      setPersistedState({ scopeKey: activeScopeKey, value: false });
      setStorageError('');
      return true;
    } catch (error) {
      setStorageError(error instanceof Error ? error.message : 'Le brouillon local n’a pas pu être supprimé.');
      return false;
    }
  };

  const clearAfterSubmit = (): void => {
    if (!scope) return;
    try {
      deleteScoreDraft(scope);
      setStorageError('');
    } catch {
      setStorageError('Le score est soumis, mais sa copie locale n’a pas pu être supprimée. Vérifiez le résultat avant toute nouvelle soumission.');
      setRecoveryState({ scopeKey: activeScopeKey, recovery: readRecovery<T>(scope) });
      setPersistedState({ scopeKey: activeScopeKey, value: true });
      return;
    }
    setRecoveryState({ scopeKey: activeScopeKey, recovery: { status: 'none' } });
    setPersistedState({ scopeKey: activeScopeKey, value: false });
  };

  return { recovery, isPersisted, storageError, markRestored, discard, clearAfterSubmit };
}
