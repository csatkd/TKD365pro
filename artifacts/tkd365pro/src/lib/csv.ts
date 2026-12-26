// Valeurs entre guillemets dès qu'elles contiennent un séparateur, un guillemet
// ou un saut de ligne (y compris un retour chariot seul).
function escapeCSV(val: unknown): string {
  const str = val == null ? '' : String(val);
  return /[",\r\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
}

export function rowsToCSV(headers: string[], rows: Record<string, unknown>[]): string {
  const head = headers.map(escapeCSV).join(',');
  const body = rows.map((r) => headers.map((h) => escapeCSV(r[h])).join(',')).join('\n');
  return `${head}\n${body}`;
}

export function downloadCSV(filename: string, content: string) {
  // Le BOM permet à Excel de lire les accents en UTF-8.
  const blob = new Blob(['\uFEFF' + content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
