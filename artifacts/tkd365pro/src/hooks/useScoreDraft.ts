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
  const [recovery, setRecovery] = useState<ScoreDraftRecovery<T>>(() => readRecovery<T>(scope));
  const [isPersisted, setIsPersisted] = useState(() => recovery.status === 'available');
  const [storageError, setStorageError] = useState('');

  useLayoutEffect(() => {
    if (!scope || !isDirty || recovery.status !== 'none') return;
    try {
      saveScoreDraft(scope, value);
      setIsPersisted(true);
      setStorageError('');
    } catch (error) {
      setIsPersisted(false);
      setStorageError(error instanceof Error ? error.message : 'Le brouillon n’a pas pu être conservé.');
    }
  }, [
    scope?.userId,
    scope?.competitionId,
    scope?.slotId,
    scope?.discipline,
    scope?.tatamiNumber,
    scope?.categoryName,
    scope?.roundName,
    scope?.matchId,
    value,
    isDirty,
    recovery.status,
  ]);

  const markRestored = () => {
    setRecovery({ status: 'none' });
    setIsPersisted(true);
    setStorageError('');
  };

  const discard = (): boolean => {
    if (!scope) return false;
    try {
      deleteScoreDraft(scope);
      setRecovery({ status: 'none' });
      setIsPersisted(false);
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
    }
    setRecovery({ status: 'none' });
    setIsPersisted(false);
  };

  return { recovery, isPersisted, storageError, markRestored, discard, clearAfterSubmit };
}
