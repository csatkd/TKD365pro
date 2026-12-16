export type GuardedExportResult = 'empty' | 'unavailable' | 'exported' | 'error';

export interface GuardedExportCallbacks {
  onEmpty?: () => void;
  onUnavailable?: () => void;
  onError?: () => void;
}

/**
 * Prevents export actions from running when source data failed or has no rows.
 * The export callback is isolated so a generation/download failure is reported
 * without being mistaken for a successful export.
 */
export function runGuardedExport<Row>(
  rows: readonly Row[],
  sourceUnavailable: boolean,
  exportRows: (rows: readonly Row[]) => void,
  callbacks: GuardedExportCallbacks = {},
): GuardedExportResult {
  if (sourceUnavailable) {
    callbacks.onUnavailable?.();
    return 'unavailable';
  }
  if (rows.length === 0) {
    callbacks.onEmpty?.();
    return 'empty';
  }

  try {
    exportRows(rows);
    return 'exported';
  } catch {
    callbacks.onError?.();
    return 'error';
  }
}
