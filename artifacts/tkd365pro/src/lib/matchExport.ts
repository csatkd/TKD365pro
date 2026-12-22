/**
 * Match Result Export Utility
 * Supports PDF (jsPDF + autotable) and Excel (xlsx) export
 * for operations dashboard and referee-scoring interface
 */

export interface MatchExportRow {
  redAthlete: string;
  redClub?: string;
  redScore: number | string;
  blueAthlete?: string;
  blueClub?: string;
  blueScore?: number | string;
  winner?: string;
  bracketStage?: string;
  category?: string;
  tatami?: number | string;
  status?: string;
  timestamp: string;
  notes?: string;
}

export interface ExportOptions {
  title: string;
  subtitle?: string;
  competition?: string;
  exportedAt?: string;
}

// ─── PDF Export ───────────────────────────────────────────────────────────────

export async function exportMatchResultsPDF(
  rows: MatchExportRow[],
  options: ExportOptions
): Promise<void> {
  const { default: jsPDF } = await import('jspdf');
  const { default: autoTable } = await import('jspdf-autotable');

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

  // Header
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'bold');
  doc.text('TKD365 pro — Document officiel', doc.internal.pageSize.getWidth() / 2, 9, { align: 'center' });

  doc.setFontSize(18);
  doc.setTextColor(15, 23, 42); // navy-900
  doc.text(options.title, 14, 18);

  doc.setFontSize(10);
  doc.setTextColor(100, 116, 139); // slate-500
  if (options.subtitle) doc.text(options.subtitle, 14, 26);
  if (options.competition) doc.text(`Compétition : ${options.competition}`, 14, 32);

  const exportedAt = options.exportedAt || new Date().toLocaleString('fr-FR');
  doc.text(`Exporté le : ${exportedAt}`, 14, options.competition ? 38 : 32);

  const startY = options.competition ? 44 : 38;

  autoTable(doc, {
    startY,
    head: [[
      'Athlète Rouge',
      'Club Rouge',
      'Score Rouge',
      'Athlète Bleu',
      'Club Bleu',
      'Score Bleu',
      'Vainqueur',
      'Phase / Tour',
      'Catégorie',
      'Tatami',
      'Statut',
      'Horodatage',
    ]],
    body: rows.map(r => [
      r.redAthlete || '—',
      r.redClub || '—',
      String(r.redScore ?? '—'),
      r.blueAthlete || '—',
      r.blueClub || '—',
      String(r.blueScore ?? '—'),
      r.winner || '—',
      r.bracketStage || '—',
      r.category || '—',
      r.tatami !== undefined ? String(r.tatami) : '—',
      r.status || '—',
      r.timestamp,
    ]),
    styles: {
      fontSize: 8,
      cellPadding: 2.5,
      textColor: [15, 23, 42],
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8,
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      2: { halign: 'center', fontStyle: 'bold' },
      5: { halign: 'center', fontStyle: 'bold' },
      6: { fontStyle: 'bold' },
    },
    margin: { left: 14, right: 14 },
  });

  const filename = `resultats-matchs-${new Date().toISOString().slice(0, 10)}.pdf`;
  doc.save(filename);
}

// ─── Excel Export ─────────────────────────────────────────────────────────────

export async function exportMatchResultsExcel(
  rows: MatchExportRow[],
  options: ExportOptions
): Promise<void> {
  const XLSX = await import('xlsx');

  const wsData: (string | number)[][] = [
    ['TKD365 pro — Document officiel'],
    [options.title],
    options.subtitle ? [options.subtitle] : [],
    options.competition ? [`Compétition : ${options.competition}`] : [],
    [`Exporté le : ${options.exportedAt || new Date().toLocaleString('fr-FR')}`],
    [],
    [
      'Athlète Rouge',
      'Club Rouge',
      'Score Rouge',
      'Athlète Bleu',
      'Club Bleu',
      'Score Bleu',
      'Vainqueur',
      'Phase / Tour',
      'Catégorie',
      'Tatami',
      'Statut',
      'Horodatage',
    ],
    ...rows.map(r => [
      r.redAthlete || '',
      r.redClub || '',
      r.redScore ?? '',
      r.blueAthlete || '',
      r.blueClub || '',
      r.blueScore ?? '',
      r.winner || '',
      r.bracketStage || '',
      r.category || '',
      r.tatami !== undefined ? r.tatami : '',
      r.status || '',
      r.timestamp,
    ]),
  ].filter(row => row.length > 0);

  const ws = XLSX.utils.aoa_to_sheet(wsData);

  // Column widths
  ws['!cols'] = [
    { wch: 22 }, { wch: 18 }, { wch: 12 },
    { wch: 22 }, { wch: 18 }, { wch: 12 },
    { wch: 18 }, { wch: 18 }, { wch: 20 },
    { wch: 10 }, { wch: 14 }, { wch: 22 },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Résultats Matchs');

  const filename = `resultats-matchs-${new Date().toISOString().slice(0, 10)}.xlsx`;
  XLSX.writeFile(wb, filename);
}
