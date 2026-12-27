export const PRINT_BLOCKED_MESSAGE =
  'Le navigateur a bloqué la fenêtre d’impression. Autorisez les fenêtres contextuelles pour ce site, puis réessayez.';

/**
 * Opens a printable HTML document in a new tab. Returns false when the browser
 * blocks the window, so callers must not report a successful export.
 */
export function openPrintWindow(html: string, revokeDelayMs = 10000): boolean {
  const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8;' }));
  if (!window.open(url, '_blank')) {
    URL.revokeObjectURL(url);
    return false;
  }
  setTimeout(() => URL.revokeObjectURL(url), revokeDelayMs);
  return true;
}
