export interface RoleGettingStartedStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

interface StoredRoleProgress {
  completedStepIds?: unknown;
}

export function getRoleGettingStartedStorageKey(userId: string, role: string): string {
  return `tkd365-role-getting-started-v1:${encodeURIComponent(userId)}:${encodeURIComponent(role)}`;
}

export function isRoleGettingStartedProgressReady(
  userId: string | null | undefined,
  role: string,
  loadedStorageKey: string | null,
): boolean {
  return Boolean(userId && loadedStorageKey === getRoleGettingStartedStorageKey(userId, role));
}

export function canRenderRoleGettingStarted(
  userId: string | null | undefined,
  role: string,
  hasGuide: boolean,
  loadedStorageKey: string | null,
): boolean {
  return Boolean(
    hasGuide &&
    isRoleGettingStartedProgressReady(userId, role, loadedStorageKey),
  );
}

export function loadRoleGettingStartedProgress(
  storage: RoleGettingStartedStorage,
  userId: string,
  role: string,
  validStepIds: readonly string[],
): { completedStepIds: string[]; storageAvailable: boolean } {
  try {
    const raw = storage.getItem(getRoleGettingStartedStorageKey(userId, role));
    if (!raw) return { completedStepIds: [], storageAvailable: true };

    const saved = JSON.parse(raw) as StoredRoleProgress | null;
    const validIds = new Set(validStepIds);
    const completedStepIds = Array.isArray(saved?.completedStepIds)
      ? [...new Set(saved.completedStepIds.filter(
          (id): id is string => typeof id === 'string' && validIds.has(id),
        ))]
      : [];

    return { completedStepIds, storageAvailable: true };
  } catch {
    return { completedStepIds: [], storageAvailable: false };
  }
}

export function saveRoleGettingStartedProgress(
  storage: RoleGettingStartedStorage,
  userId: string,
  role: string,
  completedStepIds: readonly string[],
): boolean {
  try {
    storage.setItem(
      getRoleGettingStartedStorageKey(userId, role),
      JSON.stringify({ completedStepIds: [...new Set(completedStepIds)] }),
    );
    return true;
  } catch {
    return false;
  }
}
