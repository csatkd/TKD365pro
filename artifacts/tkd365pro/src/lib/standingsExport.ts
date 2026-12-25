import { withStandardFooterText } from './footerBranding';

export type ExportFormat = 'pdf' | 'excel' | 'json';
export type ExportDataset = 'standings' | 'medals' | 'athletes';

export interface ExportStanding {
  competition_name: string;
  competition_date: string | null;
  competition_city: string | null;
  discipline: string;
  category_name: string;
  weight_category: string | null;
  belt_grade: string | null;
  athlete_name: string;
  club_name: string;
  final_rank: number;
  medal: 'gold' | 'silver' | 'bronze' | null;
  total_score: number | null;
  ranking_points_awarded: number;
}

export interface ExportMeta {
  competitionName: string;
  city?: string | null;
  dateStart?: string | null;
  dateEnd?: string | null;
}

interface TableData {
  title: string;
  sheetName: string;
  columns: { header: string; key: string }[];
  rows: Record<string, string | number>[];
}

const MEDAL_LABEL: Record<string, string> = { gold: 'Or', silver: 'Argent', bronze: 'Bronze' };
const MEDAL_ORDER: Record<string, number> = { gold: 0, silver: 1, bronze: 2 };

function slugify(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
}

function categoryLabel(s: ExportStanding): string {
  const includeBelt = !/kyorugi/i.test(s.discipline);
  return [s.category_name, s.weight_category, ...(includeBelt ? [s.belt_grade] : [])].filter(Boolean).join(' · ');
}

function buildTable(dataset: ExportDataset, standings: ExportStanding[]): TableData {
  if (dataset === 'standings') {
    const sorted = [...standings].sort(
      (a, b) =>
        a.discipline.localeCompare(b.discipline) ||
        categoryLabel(a).localeCompare(categoryLabel(b)) ||
        a.final_rank - b.final_rank,
    );
    return {
      title: 'Classements finaux',
      sheetName: 'Classements',
      columns: [
        { header: 'Discipline', key: 'discipline' },
        { header: 'Catégorie', key: 'category' },
        { header: 'Rang', key: 'rank' },
        { header: 'Athlète', key: 'athlete' },
        { header: 'Club', key: 'club' },
        { header: 'Médaille', key: 'medal' },
        { header: 'Score', key: 'score' },
        { header: 'Points', key: 'points' },
      ],
      rows: sorted.map((s) => ({
        discipline: s.discipline,
        category: categoryLabel(s),
        rank: s.final_rank,
        athlete: s.athlete_name,
        club: s.club_name,
        medal: s.medal ? MEDAL_LABEL[s.medal] : '',
        score: s.total_score ?? '',
        points: s.ranking_points_awarded ?? 0,
      })),
    };
  }

  if (dataset === 'medals') {
    const medalists = standings
      .filter((s) => s.medal)
      .sort(
        (a, b) =>
          a.discipline.localeCompare(b.discipline) ||
          categoryLabel(a).localeCompare(categoryLabel(b)) ||
          MEDAL_ORDER[a.medal as string] - MEDAL_ORDER[b.medal as string],
      );
    return {
      title: 'Médaillés',
      sheetName: 'Médaillés',
      columns: [
        { header: 'Discipline', key: 'discipline' },
        { header: 'Catégorie', key: 'category' },
        { header: 'Médaille', key: 'medal' },
        { header: 'Athlète', key: 'athlete' },
        { header: 'Club', key: 'club' },
        { header: 'Points', key: 'points' },
      ],
      rows: medalists.map((s) => ({
        discipline: s.discipline,
        category: categoryLabel(s),
        medal: MEDAL_LABEL[s.medal as string],
        athlete: s.athlete_name,
        club: s.club_name,
        points: s.ranking_points_awarded ?? 0,
      })),
    };
  }

  const map = new Map<
    string,
    { athlete: string; club: string; gold: number; silver: number; bronze: number; points: number; events: number; results: string[] }
  >();
  standings.forEach((s) => {
    const key = `${s.athlete_name}__${s.club_name}`;
    if (!map.has(key)) {
      map.set(key, { athlete: s.athlete_name, club: s.club_name, gold: 0, silver: 0, bronze: 0, points: 0, events: 0, results: [] });
    }
    const a = map.get(key)!;
    if (s.medal === 'gold') a.gold += 1;
    if (s.medal === 'silver') a.silver += 1;
    if (s.medal === 'bronze') a.bronze += 1;
    a.points += s.ranking_points_awarded ?? 0;
    a.events += 1;
    a.results.push(`${s.discipline} ${categoryLabel(s)}: ${s.final_rank}e`);
  });
  const athletes = Array.from(map.values()).sort(
    (a, b) => b.gold - a.gold || b.silver - a.silver || b.bronze - a.bronze || b.points - a.points || a.athlete.localeCompare(b.athlete),
  );
  return {
    title: 'Fiches athlètes',
    sheetName: 'Athlètes',
    columns: [
      { header: 'Athlète', key: 'athlete' },
      { header: 'Club', key: 'club' },
      { header: 'Épreuves', key: 'events' },
      { header: 'Or', key: 'gold' },
      { header: 'Argent', key: 'silver' },
      { header: 'Bronze', key: 'bronze' },
      { header: 'Points', key: 'points' },
      { header: 'Résultats', key: 'results' },
    ],
    rows: athletes.map((a) => ({
      athlete: a.athlete,
      club: a.club,
      events: a.events,
      gold: a.gold,
      silver: a.silver,
      bronze: a.bronze,
      points: a.points,
      results: a.results.join(' | '),
    })),
  };
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function exportStandings(
  format: ExportFormat,
  dataset: ExportDataset,
  standings: ExportStanding[],
  meta: ExportMeta,
): Promise<number> {
  const table = buildTable(dataset, standings);
  const stamp = new Date().toISOString().slice(0, 10);
  const base = `${slugify(meta.competitionName) || 'competition'}-${slugify(table.title)}-${stamp}`;

  if (format === 'json') {
    const payload = {
      application: 'TKD365 pro',
      exportedAt: new Date().toISOString(),
      competition: {
        name: meta.competitionName,
        city: meta.city ?? null,
        dateStart: meta.dateStart ?? null,
        dateEnd: meta.dateEnd ?? null,
      },
      dataset: table.title,
      count: table.rows.length,
      data: table.rows,
    };
    triggerDownload(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' }), `${base}.json`);
    return table.rows.length;
  }

  if (format === 'excel') {
    const XLSX = await import('xlsx');
    const header = table.columns.map((c) => c.header);
    const body = table.rows.map((r) => table.columns.map((c) => r[c.key] ?? ''));
    const ws = XLSX.utils.aoa_to_sheet([
      ['TKD365 pro — Document officiel'],
      [meta.competitionName],
      [table.title, `Exporté le ${new Date().toLocaleDateString('fr-FR')}`],
      [],
      header,
      ...body,
    ]);
    ws['!cols'] = table.columns.map((c) => ({
      wch: Math.min(
        60,
        Math.max(c.header.length + 2, ...table.rows.map((r) => String(r[c.key] ?? '').length + 2)),
      ),
    }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, table.sheetName);
    XLSX.writeFile(wb, `${base}.xlsx`);
    return table.rows.length;
  }

  const { default: jsPDF } = await import('jspdf');
  const { default: autoTable } = await import('jspdf-autotable');
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageW, 30, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('TKD365 pro', pageW / 2, 11, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(11);
  doc.text(`${meta.competitionName} — ${table.title}`, 14, 19);
  doc.setFontSize(8);
  doc.setTextColor(203, 213, 225);
  const sub = [meta.city, meta.dateStart].filter(Boolean).join(' · ');
  if (sub) doc.text(sub, 14, 26);
  doc.text(`Exporté le ${new Date().toLocaleDateString('fr-FR')}`, pageW - 14, 11, { align: 'right' });

  autoTable(doc, {
    startY: 36,
    head: [table.columns.map((c) => c.header)],
    body: table.rows.map((r) => table.columns.map((c) => String(r[c.key] ?? ''))),
    styles: { fontSize: 8, cellPadding: 2, textColor: [15, 23, 42] },
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    margin: { left: 14, right: 14, bottom: 14 },
    didDrawPage: () => {
      const pageH = doc.internal.pageSize.getHeight();
      doc.setFontSize(7);
      doc.setTextColor(100, 116, 139);
      doc.text(withStandardFooterText('Document officiel pour archives fédérales'), pageW / 2, pageH - 6, { align: 'center' });
    },
  });

  doc.save(`${base}.pdf`);
  return table.rows.length;
}
