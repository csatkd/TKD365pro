'use client';
import React, { useState, useCallback, useEffect } from 'react';
import TopBar from '@/components/TopBar';
import { ToastContainer, useToast } from '@/components/ui/Toast';
import { useStaffGuard } from '@/hooks/useStaffGuard';

import { Download, FileText, FileSpreadsheet, Filter, Search, Trophy, Users, ClipboardList, Loader2, CheckCircle2, AlertCircle, Eye, RefreshCw, Calendar, SlidersHorizontal, Table2, FileDown, Shield,  } from 'lucide-react';

export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

type ActiveTab = 'competition_results' | 'athlete_records' | 'enrollment_data';
type ExportFormat = 'csv' | 'pdf';
type ExportStatus = 'idle' | 'loading' | 'done' | 'error';

interface CompetitionResultRow {
  athlete: string;
  license: string;
  club: string;
  ligue: string;
  category: string;
  discipline: string;
  competition: string;
  date: string;
  rank: string;
  score: string;
  medal: string;
}

interface AthleteRecordRow {
  full_name: string;
  license: string;
  club: string;
  ligue: string;
  belt: string;
  category: string;
  gender: string;
  birth_year: string;
  competitions: number;
  wins: number;
  losses: number;
  medals: number;
  points: number;
  status: string;
}

interface EnrollmentRow {
  athlete: string;
  license: string;
  club: string;
  competition: string;
  discipline: string;
  category: string;
  enrollment_date: string;
  payment_status: string;
  approval_status: string;
  weight_class: string;
}

interface Filters {
  search: string;
  competition: string;
  discipline: string;
  category: string;
  club: string;
  dateFrom: string;
  dateTo: string;
  status: string;
}

// ─── Mock Data ────────────────────────────────────────────────────────────────

const MOCK_COMPETITION_RESULTS: CompetitionResultRow[] = [
  { athlete: 'Ahmed Ben Ali', license: 'TKD-2024-001', club: 'Club Étoile Tunis', ligue: 'Ligue Tunis', category: 'U18 -58kg', discipline: 'Kyorugi', competition: 'Championnat National U18', date: '14/04/2026', rank: '1', score: '12-8', medal: '🥇 Or' },
  { athlete: 'Bilel Chaabane', license: 'TKD-2024-007', club: 'Club Monastir TKD', ligue: 'Ligue Centre', category: 'U18 -58kg', discipline: 'Kyorugi', competition: 'Championnat National U18', date: '14/04/2026', rank: '2', score: '8-12', medal: '🥈 Argent' },
  { athlete: 'Karim Bouazizi', license: 'TKD-2024-005', club: 'Club Nabeul TKD', ligue: 'Ligue Cap Bon', category: 'U18 -58kg', discipline: 'Kyorugi', competition: 'Championnat National U18', date: '14/04/2026', rank: '3', score: '7-9', medal: '🥉 Bronze' },
  { athlete: 'Youssef Mansouri', license: 'TKD-2024-003', club: 'Club Sousse Elite', ligue: 'Ligue Sousse', category: 'Senior Homme Dan', discipline: 'Poomsae', competition: 'Championnat National Poomsae', date: '04/05/2026', rank: '1', score: '8.45', medal: '🥇 Or' },
  { athlete: 'Nour Hamdi', license: 'TKD-2024-006', club: 'Club Ariana TKD', ligue: 'Ligue Tunis', category: 'U18 Femme Dan', discipline: 'Poomsae', competition: 'Championnat National Poomsae', date: '04/05/2026', rank: '2', score: '8.12', medal: '🥈 Argent' },
  { athlete: 'Sarra Khelifi', license: 'TKD-2024-004', club: 'Club Bizerte TKD', ligue: 'Ligue Nord', category: 'U15 Couleur', discipline: 'Poomsae', competition: 'Championnat National Poomsae', date: '04/05/2026', rank: '1', score: '7.92', medal: '🥇 Or' },
  { athlete: 'Fatma Trabelsi', license: 'TKD-2024-002', club: 'Club Sfax TKD', ligue: 'Ligue Sfax', category: 'Senior -67kg', discipline: 'Kyorugi', competition: 'Open Ligue Sfax', date: '22/03/2026', rank: '2', score: '9-11', medal: '🥈 Argent' },
  { athlete: 'Ines Belhaj', license: 'TKD-2024-008', club: 'Club Gafsa TKD', ligue: 'Ligue Sud', category: 'U21 -57kg', discipline: 'Kyorugi', competition: 'Open Ligue Sfax', date: '22/03/2026', rank: '3', score: '6-8', medal: '🥉 Bronze' },
  { athlete: 'Mohamed Gharbi', license: 'TKD-2024-009', club: 'Club Gafsa TKD', ligue: 'Ligue Sud', category: 'U21 -80kg', discipline: 'Kyorugi', competition: 'Coupe Interclubs', date: '10/05/2026', rank: '1', score: '15-6', medal: '🥇 Or' },
  { athlete: 'Leila Hamdi', license: 'TKD-2024-010', club: 'Club Kairouan TKD', ligue: 'Ligue Centre', category: 'Senior Femme Dan', discipline: 'Poomsae', competition: 'Championnat National Poomsae', date: '04/05/2026', rank: '3', score: '7.65', medal: '🥉 Bronze' },
];

const MOCK_ATHLETE_RECORDS: AthleteRecordRow[] = [
  { full_name: 'Ahmed Ben Ali', license: 'TKD-2024-001', club: 'Club Étoile Tunis', ligue: 'Ligue Tunis', belt: 'Noire 1er Dan', category: 'U18 -58kg', gender: 'H', birth_year: '2008', competitions: 8, wins: 6, losses: 2, medals: 4, points: 1240, status: 'Actif' },
  { full_name: 'Fatma Trabelsi', license: 'TKD-2024-002', club: 'Club Sfax TKD', ligue: 'Ligue Sfax', belt: 'Noire 1er Dan', category: 'Senior -67kg', gender: 'F', birth_year: '2001', competitions: 7, wins: 5, losses: 2, medals: 3, points: 1080, status: 'Actif' },
  { full_name: 'Youssef Mansouri', license: 'TKD-2024-003', club: 'Club Sousse Elite', ligue: 'Ligue Sousse', belt: 'Noire 2e Dan', category: 'Senior Homme Dan', gender: 'H', birth_year: '1999', competitions: 9, wins: 7, losses: 2, medals: 5, points: 1420, status: 'Actif' },
  { full_name: 'Sarra Khelifi', license: 'TKD-2024-004', club: 'Club Bizerte TKD', ligue: 'Ligue Nord', belt: 'Verte', category: 'U15 Couleur', gender: 'F', birth_year: '2011', competitions: 5, wins: 4, losses: 1, medals: 3, points: 980, status: 'Actif' },
  { full_name: 'Karim Bouazizi', license: 'TKD-2024-005', club: 'Club Nabeul TKD', ligue: 'Ligue Cap Bon', belt: 'Noire 1er Dan', category: 'U21 -68kg', gender: 'H', birth_year: '2005', competitions: 6, wins: 3, losses: 3, medals: 2, points: 720, status: 'Actif' },
  { full_name: 'Nour Hamdi', license: 'TKD-2024-006', club: 'Club Ariana TKD', ligue: 'Ligue Tunis', belt: 'Noire 1er Dan', category: 'U18 Femme Dan', gender: 'F', birth_year: '2008', competitions: 6, wins: 4, losses: 2, medals: 2, points: 690, status: 'Actif' },
  { full_name: 'Bilel Chaabane', license: 'TKD-2024-007', club: 'Club Monastir TKD', ligue: 'Ligue Centre', belt: 'Noire 2e Dan', category: 'Senior -74kg', gender: 'H', birth_year: '1998', competitions: 7, wins: 3, losses: 4, medals: 2, points: 480, status: 'Actif' },
  { full_name: 'Ines Belhaj', license: 'TKD-2024-008', club: 'Club Gafsa TKD', ligue: 'Ligue Sud', belt: 'Rouge', category: 'U21 -57kg', gender: 'F', birth_year: '2005', competitions: 5, wins: 2, losses: 3, medals: 1, points: 310, status: 'Actif' },
  { full_name: 'Mohamed Gharbi', license: 'TKD-2024-009', club: 'Club Gafsa TKD', ligue: 'Ligue Sud', belt: 'Rouge', category: 'U21 -80kg', gender: 'H', birth_year: '2005', competitions: 5, wins: 2, losses: 3, medals: 1, points: 380, status: 'Actif' },
  { full_name: 'Leila Hamdi', license: 'TKD-2024-010', club: 'Club Kairouan TKD', ligue: 'Ligue Centre', belt: 'Bleue', category: 'Senior Femme Dan', gender: 'F', birth_year: '2002', competitions: 4, wins: 3, losses: 1, medals: 2, points: 540, status: 'Suspendu' },
];

const MOCK_ENROLLMENT_DATA: EnrollmentRow[] = [
  { athlete: 'Ahmed Ben Ali', license: 'TKD-2024-001', club: 'Club Étoile Tunis', competition: 'Championnat National U18', discipline: 'Kyorugi', category: 'U18 -58kg', enrollment_date: '01/04/2026', payment_status: 'Payé', approval_status: 'Approuvé', weight_class: '-58kg' },
  { athlete: 'Fatma Trabelsi', license: 'TKD-2024-002', club: 'Club Sfax TKD', competition: 'Open Ligue Sfax', discipline: 'Kyorugi', category: 'Senior -67kg', enrollment_date: '10/03/2026', payment_status: 'Payé', approval_status: 'Approuvé', weight_class: '-67kg' },
  { athlete: 'Youssef Mansouri', license: 'TKD-2024-003', club: 'Club Sousse Elite', competition: 'Championnat National Poomsae', discipline: 'Poomsae', category: 'Senior Homme Dan', enrollment_date: '20/04/2026', payment_status: 'Payé', approval_status: 'Approuvé', weight_class: 'N/A' },
  { athlete: 'Sarra Khelifi', license: 'TKD-2024-004', club: 'Club Bizerte TKD', competition: 'Championnat National Poomsae', discipline: 'Poomsae', category: 'U15 Couleur', enrollment_date: '20/04/2026', payment_status: 'Payé', approval_status: 'Approuvé', weight_class: 'N/A' },
  { athlete: 'Karim Bouazizi', license: 'TKD-2024-005', club: 'Club Nabeul TKD', competition: 'Championnat National U18', discipline: 'Kyorugi', category: 'U18 -58kg', enrollment_date: '02/04/2026', payment_status: 'Payé', approval_status: 'Approuvé', weight_class: '-58kg' },
  { athlete: 'Nour Hamdi', license: 'TKD-2024-006', club: 'Club Ariana TKD', competition: 'Championnat National Poomsae', discipline: 'Poomsae', category: 'U18 Femme Dan', enrollment_date: '21/04/2026', payment_status: 'En attente', approval_status: 'En attente', weight_class: 'N/A' },
  { athlete: 'Bilel Chaabane', license: 'TKD-2024-007', club: 'Club Monastir TKD', competition: 'Championnat National U18', discipline: 'Kyorugi', category: 'U18 -58kg', enrollment_date: '03/04/2026', payment_status: 'Payé', approval_status: 'Approuvé', weight_class: '-58kg' },
  { athlete: 'Ines Belhaj', license: 'TKD-2024-008', club: 'Club Gafsa TKD', competition: 'Open Ligue Sfax', discipline: 'Kyorugi', category: 'U21 -57kg', enrollment_date: '11/03/2026', payment_status: 'Payé', approval_status: 'Approuvé', weight_class: '-57kg' },
  { athlete: 'Mohamed Gharbi', license: 'TKD-2024-009', club: 'Club Gafsa TKD', competition: 'Coupe Interclubs', discipline: 'Kyorugi', category: 'U21 -80kg', enrollment_date: '28/04/2026', payment_status: 'Payé', approval_status: 'Approuvé', weight_class: '-80kg' },
  { athlete: 'Leila Hamdi', license: 'TKD-2024-010', club: 'Club Kairouan TKD', competition: 'Championnat National Poomsae', discipline: 'Poomsae', category: 'Senior Femme Dan', enrollment_date: '22/04/2026', payment_status: 'Refusé', approval_status: 'Refusé', weight_class: 'N/A' },
];

// ─── CSV Helpers ──────────────────────────────────────────────────────────────

function toCSV(rows: Record<string, unknown>[]): string {
  if (!rows.length) return '';
  const headers = Object.keys(rows[0]);
  const escape = (v: unknown) => {
    const s = String(v ?? '');
    return s.includes(',') || s.includes('"') || s.includes('\n') ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [headers.join(','), ...rows.map((r) => headers.map((h) => escape(r[h])).join(','))].join('\n');
}

function downloadCSV(content: string, filename: string) {
  const blob = new Blob(['\uFEFF' + content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function downloadPDF(title: string, headers: string[], rows: string[][], filename: string) {
  const now = new Date().toLocaleDateString('fr-FR');
  const tableRows = rows.map((r) => `<tr>${r.map((c) => `<td style="padding:6px 10px;border-bottom:1px solid #e5e7eb;font-size:11px;">${c}</td>`).join('')}</tr>`).join('');
  const html = `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>${title}</title>
  <style>body{font-family:DM Sans,sans-serif;margin:32px;color:#1e293b;}h1{font-size:20px;margin-bottom:4px;}p.meta{font-size:12px;color:#64748b;margin-bottom:20px;}table{width:100%;border-collapse:collapse;}th{background:#1e3a5f;color:#fff;padding:8px 10px;font-size:11px;text-align:left;}tr:nth-child(even){background:#f8fafc;}</style>
  </head><body><h1>${title}</h1><p class="meta">Généré le ${now} — TKD365 Admin Export</p>
  <table><thead><tr>${headers.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${tableRows}</tbody></table></body></html>`;
  const blob = new Blob([html], { type: 'text/html;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const win = window.open(url, '_blank');
  if (win) {
    win.onload = () => {
      win.print();
      URL.revokeObjectURL(url);
    };
  }
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function AdminDataExportPage() {
  const { isAuthorized, isLoading } = useStaffGuard(['federation']);
  const { addToast } = useToast();

  const [activeTab, setActiveTab] = useState<ActiveTab>('competition_results');
  const [filters, setFilters] = useState<Filters>({ search: '', competition: '', discipline: '', category: '', club: '', dateFrom: '', dateTo: '', status: '' });
  const [showFilters, setShowFilters] = useState(true);
  const [exportStatus, setExportStatus] = useState<ExportStatus>('idle');
  const [previewRows, setPreviewRows] = useState(10);

  // ─── Derived filtered data ────────────────────────────────────────────────

  const filteredCompetitionResults = MOCK_COMPETITION_RESULTS.filter((r) => {
    const q = filters.search.toLowerCase();
    return (
      (!q || r.athlete.toLowerCase().includes(q) || r.license.toLowerCase().includes(q) || r.club.toLowerCase().includes(q)) &&
      (!filters.competition || r.competition === filters.competition) &&
      (!filters.discipline || r.discipline === filters.discipline) &&
      (!filters.category || r.category === filters.category) &&
      (!filters.club || r.club === filters.club) &&
      (!filters.dateFrom || r.date >= filters.dateFrom) &&
      (!filters.dateTo || r.date <= filters.dateTo)
    );
  });

  const filteredAthleteRecords = MOCK_ATHLETE_RECORDS.filter((r) => {
    const q = filters.search.toLowerCase();
    return (
      (!q || r.full_name.toLowerCase().includes(q) || r.license.toLowerCase().includes(q) || r.club.toLowerCase().includes(q)) &&
      (!filters.discipline || r.belt.toLowerCase().includes(filters.discipline.toLowerCase())) &&
      (!filters.category || r.category === filters.category) &&
      (!filters.club || r.club === filters.club) &&
      (!filters.status || r.status === filters.status)
    );
  });

  const filteredEnrollmentData = MOCK_ENROLLMENT_DATA.filter((r) => {
    const q = filters.search.toLowerCase();
    return (
      (!q || r.athlete.toLowerCase().includes(q) || r.license.toLowerCase().includes(q) || r.club.toLowerCase().includes(q)) &&
      (!filters.competition || r.competition === filters.competition) &&
      (!filters.discipline || r.discipline === filters.discipline) &&
      (!filters.category || r.category === filters.category) &&
      (!filters.club || r.club === filters.club) &&
      (!filters.status || r.approval_status === filters.status)
    );
  });

  const activeRows = activeTab === 'competition_results' ? filteredCompetitionResults : activeTab === 'athlete_records' ? filteredAthleteRecords : filteredEnrollmentData;

  // ─── Export handlers ──────────────────────────────────────────────────────

  const handleExport = useCallback(async (format: ExportFormat) => {
    setExportStatus('loading');
    await new Promise((r) => setTimeout(r, 600));
    try {
      if (activeTab === 'competition_results') {
        const rows = filteredCompetitionResults.map((r) => ({
          'Athlète': r.athlete, 'Licence': r.license, 'Club': r.club, 'Ligue': r.ligue,
          'Catégorie': r.category, 'Discipline': r.discipline, 'Compétition': r.competition,
          'Date': r.date, 'Rang': r.rank, 'Score': r.score, 'Médaille': r.medal,
        }));
        if (format === 'csv') {
          downloadCSV(toCSV(rows), `resultats_competitions_${Date.now()}.csv`);
        } else {
          const headers = Object.keys(rows[0]);
          downloadPDF('Résultats des Compétitions', headers, rows.map((r) => Object.values(r).map(String)), `resultats_competitions_${Date.now()}.pdf`);
        }
      } else if (activeTab === 'athlete_records') {
        const rows = filteredAthleteRecords.map((r) => ({
          'Athlète': r.full_name, 'Licence': r.license, 'Club': r.club, 'Ligue': r.ligue,
          'Ceinture': r.belt, 'Catégorie': r.category, 'Genre': r.gender, 'Année naissance': r.birth_year,
          'Compétitions': String(r.competitions), 'Victoires': String(r.wins), 'Défaites': String(r.losses),
          'Médailles': String(r.medals), 'Points': String(r.points), 'Statut': r.status,
        }));
        if (format === 'csv') {
          downloadCSV(toCSV(rows), `dossiers_athletes_${Date.now()}.csv`);
        } else {
          const headers = Object.keys(rows[0]);
          downloadPDF('Dossiers des Athlètes', headers, rows.map((r) => Object.values(r).map(String)), `dossiers_athletes_${Date.now()}.pdf`);
        }
      } else {
        const rows = filteredEnrollmentData.map((r) => ({
          'Athlète': r.athlete, 'Licence': r.license, 'Club': r.club, 'Compétition': r.competition,
          'Discipline': r.discipline, 'Catégorie': r.category, 'Date inscription': r.enrollment_date,
          'Paiement': r.payment_status, 'Approbation': r.approval_status, 'Catégorie poids': r.weight_class,
        }));
        if (format === 'csv') {
          downloadCSV(toCSV(rows), `inscriptions_${Date.now()}.csv`);
        } else {
          const headers = Object.keys(rows[0]);
          downloadPDF('Données d\'Inscription', headers, rows.map((r) => Object.values(r).map(String)), `inscriptions_${Date.now()}.pdf`);
        }
      }
      setExportStatus('done');
      addToast({ type: 'success', message: `Export ${format.toUpperCase()} généré avec succès (${activeRows.length} lignes)` });
    } catch {
      setExportStatus('error');
      addToast({ type: 'error', message: 'Erreur lors de la génération de l\'export' });
    } finally {
      setTimeout(() => setExportStatus('idle'), 2000);
    }
  }, [activeTab, filteredCompetitionResults, filteredAthleteRecords, filteredEnrollmentData, activeRows.length, addToast]);

  const resetFilters = () => setFilters({ search: '', competition: '', discipline: '', category: '', club: '', dateFrom: '', dateTo: '', status: '' });

  if (isLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-[#1e3a5f]" />
      </div>
    );
  }

  if (!isAuthorized) return null;

  // ─── Tab config ───────────────────────────────────────────────────────────

  const tabs: { key: ActiveTab; label: string; icon: React.ReactNode; count: number; color: string }[] = [
    { key: 'competition_results', label: 'Résultats Compétitions', icon: <Trophy className="w-4 h-4" />, count: filteredCompetitionResults.length, color: 'text-orange-600' },
    { key: 'athlete_records', label: 'Dossiers Athlètes', icon: <Users className="w-4 h-4" />, count: filteredAthleteRecords.length, color: 'text-teal-600' },
    { key: 'enrollment_data', label: 'Données d\'Inscription', icon: <ClipboardList className="w-4 h-4" />, count: filteredEnrollmentData.length, color: 'text-violet-600' },
  ];

  // ─── Unique filter options ────────────────────────────────────────────────

  const competitions = [...new Set(MOCK_COMPETITION_RESULTS.map((r) => r.competition))];
  const disciplines = ['Kyorugi', 'Poomsae'];
  const categories = [...new Set([...MOCK_COMPETITION_RESULTS.map((r) => r.category), ...MOCK_ATHLETE_RECORDS.map((r) => r.category)])];
  const clubs = [...new Set([...MOCK_COMPETITION_RESULTS.map((r) => r.club)])];
  const statuses = activeTab === 'athlete_records' ? ['Actif', 'Suspendu'] : ['Approuvé', 'En attente', 'Refusé'];

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer />

      <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 lg:px-8 py-8">

        {/* ── Header ── */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <div className="w-8 h-8 rounded-lg bg-[#1e3a5f] flex items-center justify-center">
                <FileDown className="w-4 h-4 text-white" />
              </div>
              <span className="text-xs font-semibold text-[#1e3a5f] uppercase tracking-widest">Administration</span>
              <span className="flex items-center gap-1 text-xs bg-red-50 text-red-700 border border-red-200 rounded-full px-2 py-0.5 font-medium">
                <Shield className="w-3 h-3" /> Fédération uniquement
              </span>
            </div>
            <h1 className="text-2xl font-bold text-slate-900">Centre d'Export des Données</h1>
            <p className="text-sm text-slate-500 mt-0.5">Interrogez, filtrez et exportez les données fédérales en CSV ou PDF</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowFilters((v) => !v)}
              className="flex items-center gap-2 px-3 py-2 text-sm font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
            >
              <SlidersHorizontal className="w-4 h-4" />
              {showFilters ? 'Masquer filtres' : 'Afficher filtres'}
            </button>
            <button
              onClick={resetFilters}
              className="flex items-center gap-2 px-3 py-2 text-sm font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
            >
              <RefreshCw className="w-4 h-4" />
              Réinitialiser
            </button>
          </div>
        </div>

        {/* ── Tabs ── */}
        <div className="flex gap-1 bg-white border border-slate-200 rounded-xl p-1 mb-6 w-fit">
          {tabs.map((tab) => (
            <button
              key={tab.key}
              onClick={() => { setActiveTab(tab.key); resetFilters(); }}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                activeTab === tab.key
                  ? 'bg-[#1e3a5f] text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              <span className={activeTab === tab.key ? 'text-white' : tab.color}>{tab.icon}</span>
              <span className="hidden sm:inline">{tab.label}</span>
              <span className={`text-xs px-1.5 py-0.5 rounded-full font-semibold ${activeTab === tab.key ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500'}`}>
                {tab.count}
              </span>
            </button>
          ))}
        </div>

        {/* ── Filters Panel ── */}
        {showFilters && (
          <div className="bg-white border border-slate-200 rounded-xl p-5 mb-6">
            <div className="flex items-center gap-2 mb-4">
              <Filter className="w-4 h-4 text-slate-400" />
              <span className="text-sm font-semibold text-slate-700">Filtres de requête</span>
              {Object.values(filters).some(Boolean) && (
                <span className="text-xs bg-[#1e3a5f] text-white rounded-full px-2 py-0.5">
                  {Object.values(filters).filter(Boolean).length} actif(s)
                </span>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {/* Search */}
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  type="text"
                  placeholder="Rechercher athlète, licence, club…"
                  value={filters.search}
                  onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
                  className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20 focus:border-[#1e3a5f]"
                />
              </div>

              {/* Competition */}
              {(activeTab === 'competition_results' || activeTab === 'enrollment_data') && (
                <select
                  value={filters.competition}
                  onChange={(e) => setFilters((f) => ({ ...f, competition: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20 focus:border-[#1e3a5f] bg-white"
                >
                  <option value="">Toutes les compétitions</option>
                  {competitions.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              )}

              {/* Discipline */}
              <select
                value={filters.discipline}
                onChange={(e) => setFilters((f) => ({ ...f, discipline: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20 focus:border-[#1e3a5f] bg-white"
              >
                <option value="">Toutes les disciplines</option>
                {disciplines.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>

              {/* Category */}
              <select
                value={filters.category}
                onChange={(e) => setFilters((f) => ({ ...f, category: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20 focus:border-[#1e3a5f] bg-white"
              >
                <option value="">Toutes les catégories</option>
                {categories.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>

              {/* Club */}
              <select
                value={filters.club}
                onChange={(e) => setFilters((f) => ({ ...f, club: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20 focus:border-[#1e3a5f] bg-white"
              >
                <option value="">Tous les clubs</option>
                {clubs.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>

              {/* Status */}
              {activeTab !== 'competition_results' && (
                <select
                  value={filters.status}
                  onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20 focus:border-[#1e3a5f] bg-white"
                >
                  <option value="">Tous les statuts</option>
                  {statuses.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              )}

              {/* Date range */}
              {activeTab === 'competition_results' && (
                <>
                  <div className="relative">
                    <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input
                      type="text"
                      placeholder="Date début (jj/mm/aaaa)"
                      value={filters.dateFrom}
                      onChange={(e) => setFilters((f) => ({ ...f, dateFrom: e.target.value }))}
                      className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20 focus:border-[#1e3a5f]"
                    />
                  </div>
                  <div className="relative">
                    <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input
                      type="text"
                      placeholder="Date fin (jj/mm/aaaa)"
                      value={filters.dateTo}
                      onChange={(e) => setFilters((f) => ({ ...f, dateTo: e.target.value }))}
                      className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20 focus:border-[#1e3a5f]"
                    />
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* ── Results Summary + Export Actions ── */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 text-sm text-slate-600">
              <Table2 className="w-4 h-4 text-slate-400" />
              <span><span className="font-semibold text-slate-900">{activeRows.length}</span> enregistrement(s) trouvé(s)</span>
            </div>
            {activeRows.length > 0 && (
              <div className="flex items-center gap-1 text-xs text-slate-500">
                <Eye className="w-3.5 h-3.5" />
                Aperçu des {Math.min(previewRows, activeRows.length)} premiers
              </div>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => handleExport('csv')}
              disabled={exportStatus === 'loading' || activeRows.length === 0}
              className="flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors"
            >
              {exportStatus === 'loading' ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileSpreadsheet className="w-4 h-4" />}
              Export CSV
            </button>
            <button
              onClick={() => handleExport('pdf')}
              disabled={exportStatus === 'loading' || activeRows.length === 0}
              className="flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#1e3a5f] hover:bg-[#162d4a] disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors"
            >
              {exportStatus === 'loading' ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4" />}
              Export PDF
            </button>
            {exportStatus === 'done' && (
              <span className="flex items-center gap-1 text-sm text-emerald-600 font-medium">
                <CheckCircle2 className="w-4 h-4" /> Exporté
              </span>
            )}
            {exportStatus === 'error' && (
              <span className="flex items-center gap-1 text-sm text-red-600 font-medium">
                <AlertCircle className="w-4 h-4" /> Erreur
              </span>
            )}
          </div>
        </div>

        {/* ── Data Table ── */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {activeRows.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-slate-400">
              <Search className="w-10 h-10 mb-3 opacity-40" />
              <p className="text-sm font-medium">Aucun résultat pour ces filtres</p>
              <button onClick={resetFilters} className="mt-3 text-xs text-[#1e3a5f] hover:underline font-medium">Réinitialiser les filtres</button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              {/* Competition Results Table */}
              {activeTab === 'competition_results' && (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200">
                      {['Rang', 'Médaille', 'Athlète', 'Licence', 'Club', 'Ligue', 'Catégorie', 'Discipline', 'Compétition', 'Date', 'Score'].map((h) => (
                        <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide whitespace-nowrap">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(filteredCompetitionResults.slice(0, previewRows)).map((r, i) => (
                      <tr key={i} className="hover:bg-slate-50 transition-colors">
                        <td className="px-4 py-3 font-bold text-slate-900">#{r.rank}</td>
                        <td className="px-4 py-3 text-base">{r.medal}</td>
                        <td className="px-4 py-3 font-medium text-slate-900 whitespace-nowrap">{r.athlete}</td>
                        <td className="px-4 py-3 text-slate-500 font-mono text-xs">{r.license}</td>
                        <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{r.club}</td>
                        <td className="px-4 py-3 text-slate-500 whitespace-nowrap">{r.ligue}</td>
                        <td className="px-4 py-3"><span className="px-2 py-0.5 bg-orange-50 text-orange-700 rounded-full text-xs font-medium whitespace-nowrap">{r.category}</span></td>
                        <td className="px-4 py-3"><span className={`px-2 py-0.5 rounded-full text-xs font-medium ${r.discipline === 'Kyorugi' ? 'bg-blue-50 text-blue-700' : 'bg-purple-50 text-purple-700'}`}>{r.discipline}</span></td>
                        <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{r.competition}</td>
                        <td className="px-4 py-3 text-slate-500 whitespace-nowrap">{r.date}</td>
                        <td className="px-4 py-3 font-mono font-semibold text-slate-700">{r.score}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {/* Athlete Records Table */}
              {activeTab === 'athlete_records' && (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200">
                      {['Athlète', 'Licence', 'Club', 'Ligue', 'Ceinture', 'Catégorie', 'Genre', 'Né(e)', 'Compét.', 'V', 'D', 'Médailles', 'Points', 'Statut'].map((h) => (
                        <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide whitespace-nowrap">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredAthleteRecords.slice(0, previewRows).map((r, i) => (
                      <tr key={i} className="hover:bg-slate-50 transition-colors">
                        <td className="px-4 py-3 font-medium text-slate-900 whitespace-nowrap">{r.full_name}</td>
                        <td className="px-4 py-3 text-slate-500 font-mono text-xs">{r.license}</td>
                        <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{r.club}</td>
                        <td className="px-4 py-3 text-slate-500 whitespace-nowrap">{r.ligue}</td>
                        <td className="px-4 py-3"><span className="px-2 py-0.5 bg-yellow-50 text-yellow-700 rounded-full text-xs font-medium whitespace-nowrap">{r.belt}</span></td>
                        <td className="px-4 py-3"><span className="px-2 py-0.5 bg-teal-50 text-teal-700 rounded-full text-xs font-medium whitespace-nowrap">{r.category}</span></td>
                        <td className="px-4 py-3 text-center"><span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${r.gender === 'H' ? 'bg-blue-50 text-blue-700' : 'bg-pink-50 text-pink-700'}`}>{r.gender}</span></td>
                        <td className="px-4 py-3 text-slate-500">{r.birth_year}</td>
                        <td className="px-4 py-3 text-center font-semibold text-slate-700">{r.competitions}</td>
                        <td className="px-4 py-3 text-center font-semibold text-emerald-600">{r.wins}</td>
                        <td className="px-4 py-3 text-center font-semibold text-red-500">{r.losses}</td>
                        <td className="px-4 py-3 text-center font-semibold text-amber-600">{r.medals}</td>
                        <td className="px-4 py-3 text-center font-bold text-[#1e3a5f]">{r.points}</td>
                        <td className="px-4 py-3">
                          <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${r.status === 'Actif' ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`}>{r.status}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {/* Enrollment Data Table */}
              {activeTab === 'enrollment_data' && (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200">
                      {['Athlète', 'Licence', 'Club', 'Compétition', 'Discipline', 'Catégorie', 'Date inscription', 'Paiement', 'Approbation', 'Catég. poids'].map((h) => (
                        <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide whitespace-nowrap">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredEnrollmentData.slice(0, previewRows).map((r, i) => (
                      <tr key={i} className="hover:bg-slate-50 transition-colors">
                        <td className="px-4 py-3 font-medium text-slate-900 whitespace-nowrap">{r.athlete}</td>
                        <td className="px-4 py-3 text-slate-500 font-mono text-xs">{r.license}</td>
                        <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{r.club}</td>
                        <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{r.competition}</td>
                        <td className="px-4 py-3"><span className={`px-2 py-0.5 rounded-full text-xs font-medium ${r.discipline === 'Kyorugi' ? 'bg-blue-50 text-blue-700' : 'bg-purple-50 text-purple-700'}`}>{r.discipline}</span></td>
                        <td className="px-4 py-3"><span className="px-2 py-0.5 bg-orange-50 text-orange-700 rounded-full text-xs font-medium whitespace-nowrap">{r.category}</span></td>
                        <td className="px-4 py-3 text-slate-500 whitespace-nowrap">{r.enrollment_date}</td>
                        <td className="px-4 py-3">
                          <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${r.payment_status === 'Payé' ? 'bg-emerald-50 text-emerald-700' : r.payment_status === 'En attente' ? 'bg-amber-50 text-amber-700' : 'bg-red-50 text-red-700'}`}>{r.payment_status}</span>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${r.approval_status === 'Approuvé' ? 'bg-emerald-50 text-emerald-700' : r.approval_status === 'En attente' ? 'bg-amber-50 text-amber-700' : 'bg-red-50 text-red-700'}`}>{r.approval_status}</span>
                        </td>
                        <td className="px-4 py-3 font-mono text-slate-600">{r.weight_class}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {/* Show more / pagination */}
          {activeRows.length > previewRows && (
            <div className="flex items-center justify-between px-4 py-3 border-t border-slate-100 bg-slate-50">
              <span className="text-xs text-slate-500">Affichage de {Math.min(previewRows, activeRows.length)} sur {activeRows.length} enregistrements</span>
              <button
                onClick={() => setPreviewRows((v) => v + 10)}
                className="text-xs font-semibold text-[#1e3a5f] hover:underline"
              >
                Afficher 10 de plus
              </button>
            </div>
          )}
        </div>

        {/* ── Export info footer ── */}
        <div className="mt-4 flex items-start gap-2 text-xs text-slate-400">
          <Download className="w-3.5 h-3.5 mt-0.5 shrink-0" />
          <span>
            L'export CSV inclut tous les enregistrements filtrés avec encodage UTF-8 (BOM). L'export PDF ouvre une fenêtre d'impression avec mise en page optimisée pour l'impression officielle.
          </span>
        </div>
      </div>
    </div>
  );
}
