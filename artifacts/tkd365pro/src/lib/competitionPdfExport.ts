'use client';
import { withStandardFooterText } from './footerBranding';

// ─── Types (mirrored from competition-final-dashboard) ────────────────────────
export type Discipline = 'kyorugi' | 'poomsae' | 'casse';
export type MatchStatus = 'pending' | 'in_progress' | 'paused' | 'completed' | 'cancelled';
export type BracketSide = 'winners' | 'losers' | 'grand_final';

export interface MatchResult {
  id: string;
  round_number: number;
  match_number: number;
  athlete1_name: string;
  athlete1_club: string;
  athlete2_name: string;
  athlete2_club: string;
  score_athlete1: string;
  score_athlete2: string;
  winner_name: string;
  status: MatchStatus;
  category: string;
  format: string;
  bracket_side?: BracketSide;
  is_bye: boolean;
}

export interface AthleteRanking {
  name: string;
  club: string;
  category: string;
  wins: number;
  losses: number;
  totalScore: number;
  matchesPlayed: number;
  rank: number;
  medalProjection: 'gold' | 'silver' | 'bronze' | 'qualified' | 'eliminated' | null;
  bracketStatus: 'active' | 'eliminated' | 'champion' | 'finalist';
  discipline: Discipline;
}

// ─── Report Config ────────────────────────────────────────────────────────────
export interface ReportConfig {
  logoUrl?: string;           // URL or base64 of header logo
  footerText?: string;        // Custom footer text
  disciplines: Discipline[];  // Which disciplines to include
  language: 'fr' | 'en';     // Language toggle
}

export const DEFAULT_REPORT_CONFIG: ReportConfig = {
  logoUrl: '',
  footerText: '',
  disciplines: ['kyorugi', 'poomsae', 'casse'],
  language: 'fr',
};

// ─── i18n labels ─────────────────────────────────────────────────────────────
const LABELS = {
  fr: {
    generated: 'Généré le',
    at: 'à',
    officialDoc: 'Document Officiel — Archives Fédérales',
    competition: 'Compétition',
    finalResults: 'Résultats Finaux',
    bracketTree: 'Arbre de Brackets',
    athleteRankings: 'Classement Athlètes',
    medalProjections: 'Projections Médailles & Qualifications',
    completeFedReport: 'RAPPORT OFFICIEL DE COMPÉTITION',
    noResults: 'Aucun résultat final disponible.',
    noBrackets: 'Aucun bracket disponible.',
    noRankings: 'Aucun classement disponible.',
    noData: 'Aucune donnée disponible.',
    match: 'Match', category: 'Catégorie', bracket: 'Bracket',
    athlete1: 'Athlète 1', score: 'Score', athlete2: 'Athlète 2', winner: 'Vainqueur',
    round: 'ROUND', finished: 'terminé(s)',
    rank: '#', athlete: 'Athlète', club: 'Club', matches: 'Matchs',
    wins: 'V', losses: 'D', totalScore: 'Score Total', bracketStatus: 'Statut Bracket', projection: 'Projection',
    projectedPodium: 'Podium projeté',
    gold: '🥇 1er — Or', silver: '🥈 2e — Argent', bronze: '🥉 3e — Bronze',
    footerDefault: 'TKD365 pro — Document officiel généré automatiquement. Valide pour archives fédérales.',
    page: 'Page',
    allDisciplines: 'Toutes disciplines',
    podiumProjected: 'Podiums projetés',
    certificates: 'Certificats athlètes',
    sections: [
      '• Résultats Finaux (Kyorugi, Poomsae, Casse)',
      '• Arbres de Brackets par Round',
      '• Classements Athlètes par Discipline',
      '• Projections Médailles & Qualifications',
    ],
    bracketWinners: 'Gagnants', bracketLosers: 'Perdants', bracketGrandFinal: 'Grande Finale',
    statusCompleted: 'Terminé', statusInProgress: 'En cours', statusPending: 'En attente',
    bracketChampion: 'Champion', bracketFinalist: 'Finaliste', bracketActive: 'Actif', bracketEliminated: 'Éliminé',
    medalGold: '🥇 Or', medalSilver: '🥈 Argent', medalBronze: '🥉 Bronze', medalQualified: '✅ Qualifié', medalEliminated: '❌ Éliminé',
  },
  en: {
    generated: 'Generated on',
    at: 'at',
    officialDoc: 'Official Document — Federal Archives',
    competition: 'Competition',
    finalResults: 'Final Results',
    bracketTree: 'Bracket Tree',
    athleteRankings: 'Athlete Rankings',
    medalProjections: 'Medal Projections & Qualifications',
    completeFedReport: 'OFFICIAL COMPETITION REPORT',
    noResults: 'No final results available.',
    noBrackets: 'No brackets available.',
    noRankings: 'No rankings available.',
    noData: 'No data available.',
    match: 'Match', category: 'Category', bracket: 'Bracket',
    athlete1: 'Athlete 1', score: 'Score', athlete2: 'Athlete 2', winner: 'Winner',
    round: 'ROUND', finished: 'completed',
    rank: '#', athlete: 'Athlete', club: 'Club', matches: 'Matches',
    wins: 'W', losses: 'L', totalScore: 'Total Score', bracketStatus: 'Bracket Status', projection: 'Projection',
    projectedPodium: 'Projected Podium',
    gold: '🥇 1st — Gold', silver: '🥈 2nd — Silver', bronze: '🥉 3rd — Bronze',
    footerDefault: 'TKD365 pro — Automatically generated official document. Valid for federal archives.',
    page: 'Page',
    allDisciplines: 'All disciplines',
    podiumProjected: 'Projected podiums',
    certificates: 'Athlete certificates',
    sections: [
      '• Final Results (Kyorugi, Poomsae, Casse)',
      '• Bracket Trees by Round',
      '• Athlete Rankings by Discipline',
      '• Medal Projections & Qualifications',
    ],
    bracketWinners: 'Winners', bracketLosers: 'Losers', bracketGrandFinal: 'Grand Final',
    statusCompleted: 'Completed', statusInProgress: 'In Progress', statusPending: 'Pending',
    bracketChampion: 'Champion', bracketFinalist: 'Finalist', bracketActive: 'Active', bracketEliminated: 'Eliminated',
    medalGold: '🥇 Gold', medalSilver: '🥈 Silver', medalBronze: '🥉 Bronze', medalQualified: '✅ Qualified', medalEliminated: '❌ Eliminated',
  },
};

// ─── Helpers ──────────────────────────────────────────────────────────────────
function formatDate(): string {
  return new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function formatTime(): string {
  return new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

function disciplineLabel(d: Discipline, lang: 'fr' | 'en' = 'fr'): string {
  if (lang === 'en') return d === 'kyorugi' ? 'Kyorugi' : d === 'poomsae' ? 'Poomsae' : 'Casse';
  return d === 'kyorugi' ? 'Kyorugi' : d === 'poomsae' ? 'Poomsae' : 'Casse';
}

function medalLabel(m: string | null, lang: 'fr' | 'en' = 'fr'): string {
  if (!m) return '—';
  const L = LABELS[lang];
  const map: Record<string, string> = {
    gold: L.medalGold, silver: L.medalSilver, bronze: L.medalBronze,
    qualified: L.medalQualified, eliminated: L.medalEliminated,
  };
  return map[m] ?? m;
}

function bracketLabel(b: string, lang: 'fr' | 'en' = 'fr'): string {
  const L = LABELS[lang];
  const map: Record<string, string> = {
    champion: L.bracketChampion, finalist: L.bracketFinalist,
    active: L.bracketActive, eliminated: L.bracketEliminated,
  };
  return map[b] ?? b;
}

function bracketSideLabel(s?: BracketSide, lang: 'fr' | 'en' = 'fr'): string {
  if (!s) return '';
  const L = LABELS[lang];
  return s === 'winners' ? L.bracketWinners : s === 'losers' ? L.bracketLosers : L.bracketGrandFinal;
}

// ─── PDF Header helper ────────────────────────────────────────────────────────
async function addPdfHeader(
  jsPDF: typeof import('jspdf').jsPDF,
  doc: InstanceType<typeof import('jspdf').jsPDF>,
  title: string,
  subtitle: string,
  competitionName: string,
  config?: ReportConfig,
): Promise<number> {
  const pageW = doc.internal.pageSize.getWidth();
  const lang = config?.language ?? 'fr';
  const L = LABELS[lang];

  // Background header bar
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageW, 38, 'F');

  // Try to add logo if provided
  let logoDrawn = false;
  if (config?.logoUrl && config.logoUrl.trim()) {
    try {
      const imgData = config.logoUrl;
      doc.addImage(imgData, 'PNG', pageW - 46, 4, 30, 30);
      logoDrawn = true;
    } catch {
      // Logo failed silently, continue without it
    }
  }

  // Title
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(16);
  doc.setFont('helvetica', 'bold');
  doc.text('TKD365 pro', pageW / 2, 13, { align: 'center' });

  doc.setFontSize(11);
  doc.setFont('helvetica', 'normal');
  doc.text(title, 14, 22);

  doc.setFontSize(9);
  doc.setTextColor(148, 163, 184);
  doc.text(subtitle, 14, 30);

  // Date/time top right (shift left if logo present)
  const rightX = logoDrawn ? pageW - 50 : pageW - 14;
  doc.setFontSize(8);
  doc.setTextColor(203, 213, 225);
  doc.text(`${L.generated} ${formatDate()} ${L.at} ${formatTime()}`, rightX, 13, { align: 'right' });
  doc.text(L.officialDoc, rightX, 21, { align: 'right' });

  // Competition name bar
  doc.setFillColor(30, 41, 59);
  doc.rect(0, 38, pageW, 12, 'F');
  doc.setTextColor(226, 232, 240);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.text(`${L.competition} : ${competitionName}`, 14, 46);

  // Reset text color
  doc.setTextColor(15, 23, 42);

  return 58;
}

// ─── Footer helper ────────────────────────────────────────────────────────────
function addPdfFooter(
  doc: InstanceType<typeof import('jspdf').jsPDF>,
  pageNum: number,
  totalPages: number,
  config?: ReportConfig,
): void {
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const lang = config?.language ?? 'fr';
  const L = LABELS[lang];
  const footerText = withStandardFooterText(config?.footerText?.trim() || L.footerDefault);

  doc.setFillColor(248, 250, 252);
  doc.rect(0, pageH - 14, pageW, 14, 'F');
  doc.setDrawColor(226, 232, 240);
  doc.line(0, pageH - 14, pageW, pageH - 14);

  doc.setFontSize(7);
  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'normal');
  doc.text(footerText, pageW / 2, pageH - 5, { align: 'center' });
  doc.text(`${L.page} ${pageNum} / ${totalPages}`, pageW - 14, pageH - 5, { align: 'right' });
}

// ─── 1. Export Final Results PDF ──────────────────────────────────────────────
export async function exportFinalResultsPDF(
  matches: MatchResult[],
  discipline: Discipline,
  competitionName: string,
  config: ReportConfig = DEFAULT_REPORT_CONFIG,
): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const autoTable = (await import('jspdf-autotable')).default;
  const lang = config.language;
  const L = LABELS[lang];

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const completed = matches.filter(m => m.status === 'completed' && !m.is_bye);

  const y = await addPdfHeader(
    jsPDF, doc,
    `${L.finalResults} — ${disciplineLabel(discipline, lang)}`,
    `${completed.length} ${L.match.toLowerCase()}(s) ${L.finished} · Document officiel`,
    competitionName,
    config,
  );

  if (completed.length === 0) {
    doc.setFontSize(11);
    doc.setTextColor(100, 116, 139);
    doc.text(L.noResults, 14, y + 10);
  } else {
    autoTable(doc, {
      startY: y + 4,
      head: [[L.match, L.category, L.bracket, L.athlete1, L.score, L.athlete2, L.winner]],
      body: completed.map(m => [
        `R${m.round_number} · M${m.match_number}`,
        m.category,
        bracketSideLabel(m.bracket_side, lang),
        m.athlete1_name,
        `${m.score_athlete1 || '0'} — ${m.score_athlete2 || '0'}`,
        m.athlete2_name,
        m.winner_name || '—',
      ]),
      styles: { fontSize: 8, cellPadding: 3, textColor: [15, 23, 42] },
      headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 8 },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: {
        0: { cellWidth: 22 },
        1: { cellWidth: 45 },
        2: { cellWidth: 25 },
        3: { cellWidth: 40 },
        4: { cellWidth: 28, halign: 'center', fontStyle: 'bold' },
        5: { cellWidth: 40 },
        6: { cellWidth: 40, fontStyle: 'bold', textColor: [161, 98, 7] },
      },
      didDrawPage: (data) => {
        addPdfFooter(doc, data.pageNumber, doc.getNumberOfPages(), config);
      },
    });
  }

  addPdfFooter(doc, 1, doc.getNumberOfPages(), config);
  doc.save(`resultats-finaux-${discipline}-${competitionName.replace(/\s+/g, '-')}-${formatDate().replace(/\//g, '-')}.pdf`);
}

// ─── 2. Export Bracket Tree PDF ───────────────────────────────────────────────
export async function exportBracketTreePDF(
  matches: MatchResult[],
  discipline: Discipline,
  competitionName: string,
  config: ReportConfig = DEFAULT_REPORT_CONFIG,
): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const autoTable = (await import('jspdf-autotable')).default;
  const lang = config.language;
  const L = LABELS[lang];

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const rounds = Array.from(new Set(matches.map(m => m.round_number))).sort((a, b) => a - b);

  const y = await addPdfHeader(
    jsPDF, doc,
    `${L.bracketTree} — ${disciplineLabel(discipline, lang)}`,
    `${rounds.length} round(s) · ${matches.length} ${L.match.toLowerCase()}(s) total`,
    competitionName,
    config,
  );

  if (rounds.length === 0) {
    doc.setFontSize(11);
    doc.setTextColor(100, 116, 139);
    doc.text(L.noBrackets, 14, y + 10);
  } else {
    let currentY = y + 4;

    for (const round of rounds) {
      const roundMatches = matches.filter(m => m.round_number === round);
      const completed = roundMatches.filter(m => m.status === 'completed').length;

      doc.setFillColor(30, 41, 59);
      doc.setTextColor(255, 255, 255);
      doc.setFontSize(9);
      doc.setFont('helvetica', 'bold');
      const pageW = doc.internal.pageSize.getWidth();
      doc.rect(14, currentY, pageW - 28, 7, 'F');
      doc.text(`${L.round} ${round}  ·  ${completed}/${roundMatches.length} ${L.finished}`, 18, currentY + 5);
      currentY += 9;

      autoTable(doc, {
        startY: currentY,
        head: [[L.match, L.bracket, L.athlete1, `${L.score} 1`, L.athlete2, `${L.score} 2`, L.winner, 'Statut']],
        body: roundMatches.map(m => [
          `M${m.match_number}`,
          bracketSideLabel(m.bracket_side, lang),
          m.athlete1_name || 'BYE',
          m.score_athlete1 || '—',
          m.athlete2_name || 'BYE',
          m.score_athlete2 || '—',
          m.winner_name || '—',
          m.status === 'completed' ? L.statusCompleted : m.status === 'in_progress' ? L.statusInProgress : L.statusPending,
        ]),
        styles: { fontSize: 7.5, cellPadding: 2.5, textColor: [15, 23, 42] },
        headStyles: { fillColor: [51, 65, 85], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 7.5 },
        alternateRowStyles: { fillColor: [248, 250, 252] },
        columnStyles: {
          0: { cellWidth: 14 },
          1: { cellWidth: 24 },
          2: { cellWidth: 38 },
          3: { cellWidth: 18, halign: 'center' },
          4: { cellWidth: 38 },
          5: { cellWidth: 18, halign: 'center' },
          6: { cellWidth: 38, fontStyle: 'bold' },
          7: { cellWidth: 22, halign: 'center' },
        },
        margin: { left: 14, right: 14 },
        didDrawPage: (data) => {
          addPdfFooter(doc, data.pageNumber, doc.getNumberOfPages(), config);
        },
      });

      currentY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;

      if (currentY > doc.internal.pageSize.getHeight() - 30 && round !== rounds[rounds.length - 1]) {
        doc.addPage();
        currentY = 20;
      }
    }
  }

  addPdfFooter(doc, doc.getNumberOfPages(), doc.getNumberOfPages(), config);
  doc.save(`brackets-${discipline}-${competitionName.replace(/\s+/g, '-')}-${formatDate().replace(/\//g, '-')}.pdf`);
}

// ─── 3. Export Athlete Rankings PDF ──────────────────────────────────────────
export async function exportRankingsPDF(
  rankings: AthleteRanking[],
  discipline: Discipline,
  competitionName: string,
  config: ReportConfig = DEFAULT_REPORT_CONFIG,
): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const autoTable = (await import('jspdf-autotable')).default;
  const lang = config.language;
  const L = LABELS[lang];

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  const y = await addPdfHeader(
    jsPDF, doc,
    `${L.athleteRankings} — ${disciplineLabel(discipline, lang)}`,
    `${rankings.length} ${L.athlete.toLowerCase()}(s) · Résultats officiels`,
    competitionName,
    config,
  );

  if (rankings.length === 0) {
    doc.setFontSize(11);
    doc.setTextColor(100, 116, 139);
    doc.text(L.noRankings, 14, y + 10);
  } else {
    autoTable(doc, {
      startY: y + 4,
      head: [[L.rank, L.athlete, L.club, L.category, L.matches, L.wins, L.losses, L.totalScore, L.bracketStatus, L.projection]],
      body: rankings.map(r => [
        r.rank.toString(),
        r.name,
        r.club,
        r.category,
        r.matchesPlayed.toString(),
        r.wins.toString(),
        r.losses.toString(),
        r.totalScore.toFixed(1),
        bracketLabel(r.bracketStatus, lang),
        medalLabel(r.medalProjection, lang),
      ]),
      styles: { fontSize: 8, cellPadding: 3, textColor: [15, 23, 42] },
      headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 8 },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: {
        0: { cellWidth: 10, halign: 'center', fontStyle: 'bold' },
        1: { cellWidth: 35, fontStyle: 'bold' },
        2: { cellWidth: 30 },
        3: { cellWidth: 30 },
        4: { cellWidth: 14, halign: 'center' },
        5: { cellWidth: 10, halign: 'center', textColor: [21, 128, 61] },
        6: { cellWidth: 10, halign: 'center', textColor: [185, 28, 28] },
        7: { cellWidth: 20, halign: 'right', fontStyle: 'bold' },
        8: { cellWidth: 22, halign: 'center' },
        9: { cellWidth: 22, halign: 'center' },
      },
      didParseCell: (data) => {
        if (data.section === 'body' && data.row.index < 3) {
          const colors: [number, number, number][] = [
            [254, 249, 195],
            [241, 245, 249],
            [255, 247, 237],
          ];
          data.cell.styles.fillColor = colors[data.row.index];
        }
      },
      didDrawPage: (data) => {
        addPdfFooter(doc, data.pageNumber, doc.getNumberOfPages(), config);
      },
    });
  }

  addPdfFooter(doc, doc.getNumberOfPages(), doc.getNumberOfPages(), config);
  doc.save(`classement-${discipline}-${competitionName.replace(/\s+/g, '-')}-${formatDate().replace(/\//g, '-')}.pdf`);
}

// ─── 4. Export Medal Projections PDF ─────────────────────────────────────────
export async function exportMedalProjectionsPDF(
  rankingsByDiscipline: Record<Discipline, AthleteRanking[]>,
  competitionName: string,
  config: ReportConfig = DEFAULT_REPORT_CONFIG,
): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const autoTable = (await import('jspdf-autotable')).default;
  const lang = config.language;
  const L = LABELS[lang];

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const disciplines = config.disciplines;

  const y = await addPdfHeader(
    jsPDF, doc,
    L.medalProjections,
    `${L.allDisciplines} · ${L.podiumProjected} · ${L.certificates}`,
    competitionName,
    config,
  );

  let currentY = y + 4;

  for (const disc of disciplines) {
    const rankings = rankingsByDiscipline[disc];
    if (rankings.length === 0) continue;

    const pageW = doc.internal.pageSize.getWidth();

    const discColors: Record<Discipline, [number, number, number]> = {
      kyorugi: [153, 27, 27],
      poomsae: [109, 40, 217],
      casse: [194, 65, 12],
    };
    doc.setFillColor(...discColors[disc]);
    doc.rect(14, currentY, pageW - 28, 8, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(10);
    doc.setFont('helvetica', 'bold');
    doc.text(`${disciplineLabel(disc, lang).toUpperCase()}  ·  ${rankings.length} ${L.athlete.toLowerCase()}(s)`, 18, currentY + 5.5);
    currentY += 10;

    const podium = rankings.filter(r => r.rank <= 3 && r.matchesPlayed > 0);
    if (podium.length > 0) {
      doc.setFontSize(8);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(15, 23, 42);
      doc.text(`${L.projectedPodium} :`, 14, currentY + 4);
      currentY += 6;

      const podiumLabels = [L.gold, L.silver, L.bronze];
      podium.forEach((r, i) => {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        doc.setTextColor(100, 116, 139);
        doc.text(`${podiumLabels[i]}  ${r.name} (${r.club})  ·  ${r.wins}${L.wins}/${r.losses}${L.losses}  ·  Score: ${r.totalScore.toFixed(1)}`, 20, currentY + 4);
        currentY += 5;
      });
      currentY += 2;
    }

    autoTable(doc, {
      startY: currentY,
      head: [[L.rank, L.athlete, L.club, `${L.wins}/${L.losses}`, L.score, 'Statut', L.projection]],
      body: rankings.map(r => [
        r.rank.toString(),
        r.name,
        r.club,
        `${r.wins}/${r.losses}`,
        r.totalScore.toFixed(1),
        bracketLabel(r.bracketStatus, lang),
        medalLabel(r.medalProjection, lang),
      ]),
      styles: { fontSize: 7.5, cellPadding: 2.5, textColor: [15, 23, 42] },
      headStyles: { fillColor: discColors[disc], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 7.5 },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: {
        0: { cellWidth: 10, halign: 'center', fontStyle: 'bold' },
        1: { cellWidth: 40, fontStyle: 'bold' },
        2: { cellWidth: 35 },
        3: { cellWidth: 16, halign: 'center' },
        4: { cellWidth: 18, halign: 'right', fontStyle: 'bold' },
        5: { cellWidth: 22, halign: 'center' },
        6: { cellWidth: 30, halign: 'center', fontStyle: 'bold' },
      },
      margin: { left: 14, right: 14 },
      didParseCell: (data) => {
        if (data.section === 'body' && data.row.index < 3) {
          const colors: [number, number, number][] = [
            [254, 249, 195],
            [241, 245, 249],
            [255, 247, 237],
          ];
          data.cell.styles.fillColor = colors[data.row.index];
        }
      },
      didDrawPage: (data) => {
        addPdfFooter(doc, data.pageNumber, doc.getNumberOfPages(), config);
      },
    });

    currentY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;

    if (currentY > doc.internal.pageSize.getHeight() - 40 && disc !== disciplines[disciplines.length - 1]) {
      doc.addPage();
      currentY = 20;
    }
  }

  addPdfFooter(doc, doc.getNumberOfPages(), doc.getNumberOfPages(), config);
  doc.save(`projections-medailles-${competitionName.replace(/\s+/g, '-')}-${formatDate().replace(/\//g, '-')}.pdf`);
}

// ─── 5. Export All (complete federation record) ───────────────────────────────
export async function exportCompleteFederationRecordPDF(
  matchesByDiscipline: Record<Discipline, MatchResult[]>,
  rankingsByDiscipline: Record<Discipline, AthleteRanking[]>,
  competitionName: string,
  config: ReportConfig = DEFAULT_REPORT_CONFIG,
): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const autoTable = (await import('jspdf-autotable')).default;
  const lang = config.language;
  const L = LABELS[lang];

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const disciplines = config.disciplines;
  const pageW = doc.internal.pageSize.getWidth();

  // Cover page
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageW, doc.internal.pageSize.getHeight(), 'F');

  // Try to add logo on cover
  if (config?.logoUrl && config.logoUrl.trim()) {
    try {
      doc.addImage(config.logoUrl, 'PNG', pageW / 2 - 20, 15, 40, 30);
    } catch { /* silent */ }
  }

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(28);
  doc.setFont('helvetica', 'bold');
  doc.text('TKD365 pro', pageW / 2, 60, { align: 'center' });

  doc.setFontSize(18);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(148, 163, 184);
  doc.text(L.completeFedReport, pageW / 2, 75, { align: 'center' });

  doc.setFontSize(14);
  doc.setTextColor(226, 232, 240);
  doc.text(competitionName, pageW / 2, 92, { align: 'center' });

  doc.setFontSize(10);
  doc.setTextColor(100, 116, 139);
  doc.text(`${L.generated} ${formatDate()} ${L.at} ${formatTime()}`, pageW / 2, 105, { align: 'center' });

  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  L.sections.forEach((s, i) => {
    doc.text(s, pageW / 2, 125 + i * 8, { align: 'center' });
  });

  // Custom footer text on cover
  const footerText = withStandardFooterText(config?.footerText?.trim() || L.footerDefault);
  doc.setFontSize(8);
  doc.setTextColor(51, 65, 85);
  doc.text(footerText, pageW / 2, 175, { align: 'center' });

  // Content pages
  for (const disc of disciplines) {
    const matches = matchesByDiscipline[disc];
    const rankings = rankingsByDiscipline[disc];
    const completed = matches.filter(m => m.status === 'completed' && !m.is_bye);

    // ── Results section ──
    doc.addPage();
    const y1 = await addPdfHeader(jsPDF, doc, `${L.finalResults} — ${disciplineLabel(disc, lang)}`, `${completed.length} ${L.match.toLowerCase()}(s) ${L.finished}`, competitionName, config);

    if (completed.length > 0) {
      autoTable(doc, {
        startY: y1 + 4,
        head: [[L.match, L.category, L.bracket, L.athlete1, L.score, L.athlete2, L.winner]],
        body: completed.map(m => [
          `R${m.round_number}·M${m.match_number}`,
          m.category,
          bracketSideLabel(m.bracket_side, lang),
          m.athlete1_name,
          `${m.score_athlete1 || '0'} — ${m.score_athlete2 || '0'}`,
          m.athlete2_name,
          m.winner_name || '—',
        ]),
        styles: { fontSize: 7.5, cellPadding: 2.5, textColor: [15, 23, 42] },
        headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 7.5 },
        alternateRowStyles: { fillColor: [248, 250, 252] },
        didDrawPage: (data) => { addPdfFooter(doc, data.pageNumber, doc.getNumberOfPages(), config); },
      });
    } else {
      doc.setFontSize(10); doc.setTextColor(100, 116, 139);
      doc.text(L.noResults, 14, y1 + 10);
    }

    // ── Rankings section ──
    if (rankings.length > 0) {
      doc.addPage();
      const y2 = await addPdfHeader(jsPDF, doc, `${L.athleteRankings} — ${disciplineLabel(disc, lang)}`, `${rankings.length} ${L.athlete.toLowerCase()}(s)`, competitionName, config);
      autoTable(doc, {
        startY: y2 + 4,
        head: [[L.rank, L.athlete, L.club, L.category, L.wins, L.losses, L.score, 'Statut', L.projection]],
        body: rankings.map(r => [r.rank, r.name, r.club, r.category, r.wins, r.losses, r.totalScore.toFixed(1), bracketLabel(r.bracketStatus, lang), medalLabel(r.medalProjection, lang)]),
        styles: { fontSize: 7.5, cellPadding: 2.5, textColor: [15, 23, 42] },
        headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 7.5 },
        alternateRowStyles: { fillColor: [248, 250, 252] },
        didParseCell: (data) => {
          if (data.section === 'body' && data.row.index < 3) {
            const colors: [number, number, number][] = [[254, 249, 195], [241, 245, 249], [255, 247, 237]];
            data.cell.styles.fillColor = colors[data.row.index];
          }
        },
        didDrawPage: (data) => { addPdfFooter(doc, data.pageNumber, doc.getNumberOfPages(), config); },
      });
    }
  }

  addPdfFooter(doc, doc.getNumberOfPages(), doc.getNumberOfPages(), config);
  doc.save(`rapport-complet-${competitionName.replace(/\s+/g, '-')}-${formatDate().replace(/\//g, '-')}.pdf`);
}

// ─── 6. Batch Export (all disciplines, all report types) ─────────────────────
export interface BatchExportJob {
  id: string;
  label: string;
  discipline?: Discipline;
  type: 'results' | 'brackets' | 'rankings' | 'medals' | 'complete';
  status: 'pending' | 'running' | 'done' | 'error';
  error?: string;
}

export async function runBatchExport(
  matchesByDiscipline: Record<Discipline, MatchResult[]>,
  rankingsByDiscipline: Record<Discipline, AthleteRanking[]>,
  competitionName: string,
  config: ReportConfig,
  onProgress: (jobs: BatchExportJob[]) => void,
): Promise<void> {
  const disciplines = config.disciplines;

  const jobs: BatchExportJob[] = [
    ...disciplines.map(d => ({
      id: `results-${d}`, label: `Résultats — ${disciplineLabel(d, config.language)}`,
      discipline: d, type: 'results' as const, status: 'pending' as const,
    })),
    ...disciplines.map(d => ({
      id: `brackets-${d}`, label: `Brackets — ${disciplineLabel(d, config.language)}`,
      discipline: d, type: 'brackets' as const, status: 'pending' as const,
    })),
    ...disciplines.map(d => ({
      id: `rankings-${d}`, label: `Classements — ${disciplineLabel(d, config.language)}`,
      discipline: d, type: 'rankings' as const, status: 'pending' as const,
    })),
    { id: 'medals', label: 'Projections Médailles (toutes disciplines)', type: 'medals', status: 'pending' },
    { id: 'complete', label: 'Rapport Complet Fédéral', type: 'complete', status: 'pending' },
  ];

  onProgress([...jobs]);

  for (const job of jobs) {
    job.status = 'running';
    onProgress([...jobs]);

    try {
      // Small delay between exports to avoid browser throttling
      await new Promise(r => setTimeout(r, 400));

      if (job.type === 'results' && job.discipline) {
        await exportFinalResultsPDF(matchesByDiscipline[job.discipline], job.discipline, competitionName, config);
      } else if (job.type === 'brackets' && job.discipline) {
        await exportBracketTreePDF(matchesByDiscipline[job.discipline], job.discipline, competitionName, config);
      } else if (job.type === 'rankings' && job.discipline) {
        await exportRankingsPDF(rankingsByDiscipline[job.discipline], job.discipline, competitionName, config);
      } else if (job.type === 'medals') {
        await exportMedalProjectionsPDF(rankingsByDiscipline, competitionName, config);
      } else if (job.type === 'complete') {
        await exportCompleteFederationRecordPDF(matchesByDiscipline, rankingsByDiscipline, competitionName, config);
      }

      job.status = 'done';
    } catch (e) {
      job.status = 'error';
      job.error = e instanceof Error ? e.message : 'Erreur inconnue';
    }

    onProgress([...jobs]);
  }
}
