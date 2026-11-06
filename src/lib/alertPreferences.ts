export type AlertKind = 'starting' | 'score' | 'final';

export interface AlertPreferences {
  starting: boolean;
  score: boolean;
  final: boolean;
}

export const DEFAULT_ALERT_PREFERENCES: AlertPreferences = {
  starting: true,
  score: true,
  final: true
};

const STORAGE_PREFIX = 'tkd365:alert-prefs:';
export const ALERT_PREFS_EVENT = 'tkd365:alert-prefs-changed';

function storageKey(userId: string | null | undefined): string {
  return `${STORAGE_PREFIX}${userId ?? 'anonymous'}`;
}

export function loadAlertPreferences(userId: string | null | undefined): AlertPreferences {
  if (typeof window === 'undefined') return { ...DEFAULT_ALERT_PREFERENCES };
  try {
    const raw = window.localStorage.getItem(storageKey(userId));
    if (!raw) return { ...DEFAULT_ALERT_PREFERENCES };
    const parsed = JSON.parse(raw) as Partial<AlertPreferences>;
    return {
      starting: parsed?.starting !== false,
      score: parsed?.score !== false,
      final: parsed?.final !== false
    };
  } catch {
    return { ...DEFAULT_ALERT_PREFERENCES };
  }
}

export function saveAlertPreferences(userId: string | null | undefined, prefs: AlertPreferences): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(storageKey(userId), JSON.stringify(prefs));
    window.dispatchEvent(new CustomEvent(ALERT_PREFS_EVENT, { detail: { userId: userId ?? null } }));
  } catch {
    // storage unavailable — preferences stay in memory only
  }
}
