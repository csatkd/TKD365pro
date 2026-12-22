'use client';
import React, { useState, useCallback, useEffect } from 'react';
import TopBar from '@/components/TopBar';
import { ToastContainer, useToast } from '@/components/ui/Toast';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { createClient } from '@/lib/supabase/client';
import { runGuardedExport } from '@/lib/exportGuard';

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
  <style>body{font-family:DM Sans,sans-serif;margin:32px;color:#1e293b;}h1{font-size:20px;margin-bottom:4px;}p.meta{font-size:12px;color:#64748b;margin-bottom:20px;text-align:center;}table{width:100%;border-collapse:collapse;}th{background:#1e3a5f;color:#fff;padding:8px 10px;font-size:11px;text-align:left;}tr:nth-child(even){background:#f8fafc;}</style>
  </head><body><h1>${title}</h1><p class="meta">Généré le ${now} — TKD365 pro · Export administrateur</p>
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
  const { addToast, toasts, removeToast } = useToast();

  const [activeTab, setActiveTab] = useState<ActiveTab>('competition_results');
  const [filters, setFilters] = useState<Filters>({ search: '', competition: '', discipline: '', category: '', club: '', dateFrom: '', dateTo: '', status: '' });
  const [showFilters, setShowFilters] = useState(true);
  const [exportStatus, setExportStatus] = useState<ExportStatus>('idle');
  const [previewRows, setPreviewRows] = useState(10);

  const [competitionResults, setCompetitionResults] = useState<CompetitionResultRow[] | null>(null);
  const [athleteRecords, setAthleteRecords] = useState<AthleteRecordRow[] | null>(null);
  const [enrollmentData, setEnrollmentData] = useState<EnrollmentRow[] | null>(null);
  const [tabErrors, setTabErrors] = useState<Partial<Record<ActiveTab, boolean>>>({});

  useEffect(() => {
    let cancelled = false;
    const supabase = createClient();
    const medalMap: Record<number, string> = { 1: '🥇 Or', 2: '🥈 Argent', 3: '🥉 Bronze' };

    Promise.all([
      supabase
        .from('competition_final_results')
        .select('athlete_name, athlete_club, category_name, event_type, final_rank, total_score, created_at, competitions(name, date_start)')
        .order('created_at', { ascending: false })
        .limit(300),
      supabase
        .from('athletes')
        .select('name, license_no, club, belt, category, gender, status')
        .order('name')
        .limit(300),
      supabase
        .from('athlete_competition_entries')
        .select('athlete_id, athlete:athletes!athlete_competition_entries_athlete_id_fkey(name, license_no, club), discipline, category_name, weight_category, created_at, payment_status, admin_approval_status, competitions(name)')
        .order('created_at', { ascending: false })
        .limit(300),
    ]).then(([resResults, resAthletes, resEnrollments]) => {
      if (cancelled) return;
      const errors: Partial<Record<ActiveTab, boolean>> = {};

      if (resResults.error) {
        errors.competition_results = true;
        setCompetitionResults(null);
      } else {
        setCompetitionResults(
          (resResults.data ?? []).map((r: any) => {
            const comp = Array.isArray(r.competitions) ? r.competitions[0] : r.competitions;
            const rank = r.final_rank as number | null;
            return {
              athlete: r.athlete_name ?? '',
              license: '',
              club: r.athlete_club ?? '',
              ligue: '',
              category: r.category_name ?? '',
              discipline: r.event_type ?? '',
              competition: comp?.name ?? '',
              date: comp?.date_start ? new Date(comp.date_start).toLocaleDateString('fr-FR') : '',
              rank: rank != null ? String(rank) : '',
              score: r.total_score != null ? String(r.total_score) : '',
              medal: rank != null ? (medalMap[rank] ?? '—') : '—',
            };
          }),
        );
      }

      if (resAthletes.error) {
        errors.athlete_records = true;
        setAthleteRecords(null);
      } else {
        setAthleteRecords(
          (resAthletes.data ?? []).map((a: any) => ({
            full_name: a.name ?? '',
            license: a.license_no ?? '',
            club: a.club ?? '',
            ligue: '',
            belt: a.belt ?? '',
            category: a.category ?? '',
            gender: a.gender ?? '',
            birth_year: '',
            competitions: 0,
            wins: 0,
            losses: 0,
            medals: 0,
            points: 0,
            status: a.status === 'actif' ? 'Actif' : (a.status ?? ''),
          })),
        );
      }

      if (resEnrollments.error) {
        errors.enrollment_data = true;
        setEnrollmentData(null);
      } else {
        const payLabel: Record<string, string> = { paid: 'Payé', verified: 'Payé', pending: 'En attente', failed: 'Refusé', rejected: 'Refusé' };
        const appLabel: Record<string, string> = { approved: 'Approuvé', pending: 'En attente', rejected: 'Refusé' };
        setEnrollmentData(
          (resEnrollments.data ?? []).map((e: any) => {
            const comp = Array.isArray(e.competitions) ? e.competitions[0] : e.competitions;
            return {
              athlete: (Array.isArray(e.athlete) ? e.athlete[0] : e.athlete)?.name ?? '',
              license: (Array.isArray(e.athlete) ? e.athlete[0] : e.athlete)?.license_no ?? '',
              club: (Array.isArray(e.athlete) ? e.athlete[0] : e.athlete)?.club ?? '',
              competition: comp?.name ?? '',
              discipline: e.discipline ?? '',
              category: e.category_name ?? '',
              enrollment_date: e.created_at ? new Date(e.created_at).toLocaleDateString('fr-FR') : '',
              payment_status: payLabel[e.payment_status] ?? (e.payment_status ?? 'En attente'),
              approval_status: appLabel[e.admin_approval_status] ?? (e.admin_approval_status ?? 'En attente'),
              weight_class: e.weight_category ?? 'N/A',
            };
          }),
        );
      }

      setTabErrors(errors);
    });

    return () => { cancelled = true; };
  }, []);

  // ─── Derived filtered data ────────────────────────────────────────────────

  const filteredCompetitionResults = (competitionResults ?? []).filter((r) => {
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

  const filteredAthleteRecords = (athleteRecords ?? []).filter((r) => {
    const q = filters.search.toLowerCase();
    return (
      (!q || r.full_name.toLowerCase().includes(q) || r.license.toLowerCase().includes(q) || r.club.toLowerCase().includes(q)) &&
      (!filters.discipline || r.belt.toLowerCase().includes(filters.discipline.toLowerCase())) &&
      (!filters.category || r.category === filters.category) &&
      (!filters.club || r.club === filters.club) &&
      (!filters.status || r.status === filters.status)
    );
  });

  const filteredEnrollmentData = (enrollmentData ?? []).filter((r) => {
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
  const activeFailed = !!tabErrors[activeTab];
  const activeLoading =
    (activeTab === 'competition_results' && competitionResults === null && !tabErrors.competition_results) ||
    (activeTab === 'athlete_records' && athleteRecords === null && !tabErrors.athlete_records) ||
    (activeTab === 'enrollment_data' && enrollmentData === null && !tabErrors.enrollment_data);

  // ─── Export handlers ──────────────────────────────────────────────────────

  const handleExport = useCallback(async (format: ExportFormat) => {
    const result = runGuardedExport<CompetitionResultRow | AthleteRecordRow | EnrollmentRow>(activeRows, activeFailed, () => {
      setExportStatus('loading');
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
      addToast('success', `Export ${format.toUpperCase()} généré avec succès (${activeRows.length} lignes)`);
    }, {
      onUnavailable: () => addToast('error', 'Export impossible : les données n\'ont pas pu être chargées.'),
      onEmpty: () => addToast('warning', 'Aucune donnée à exporter. Aucun fichier généré.'),
      onError: () => {
        setExportStatus('error');
        addToast('error', 'Erreur lors de la génération de l\'export');
      },
    });
    if (result === 'exported' || result === 'error') setTimeout(() => setExportStatus('idle'), 2000);
  }, [activeTab, activeFailed, filteredCompetitionResults, filteredAthleteRecords, filteredEnrollmentData, activeRows.length, addToast]);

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

  const tabs: { key: ActiveTab; label: string; icon: React.ReactNode; count: string; color: string }[] = [
    { key: 'competition_results', label: 'Résultats Compétitions', icon: <Trophy className="w-4 h-4" />, count: tabErrors.competition_results || competitionResults === null ? '—' : String(filteredCompetitionResults.length), color: 'text-orange-600' },
    { key: 'athlete_records', label: 'Dossiers Athlètes', icon: <Users className="w-4 h-4" />, count: tabErrors.athlete_records || athleteRecords === null ? '—' : String(filteredAthleteRecords.length), color: 'text-teal-600' },
    { key: 'enrollment_data', label: 'Données d\'Inscription', icon: <ClipboardList className="w-4 h-4" />, count: tabErrors.enrollment_data || enrollmentData === null ? '—' : String(filteredEnrollmentData.length), color: 'text-violet-600' },
  ];

  // ─── Unique filter options ────────────────────────────────────────────────

  const competitions = [...new Set([...(competitionResults ?? []).map((r) => r.competition), ...(enrollmentData ?? []).map((r) => r.competition)].filter(Boolean))];
  const disciplines = ['Kyorugi', 'Poomsae'];
  const categories = [...new Set([...(competitionResults ?? []).map((r) => r.category), ...(athleteRecords ?? []).map((r) => r.category), ...(enrollmentData ?? []).map((r) => r.category)].filter(Boolean))];
  const clubs = [...new Set([...(competitionResults ?? []).map((r) => r.club), ...(athleteRecords ?? []).map((r) => r.club), ...(enrollmentData ?? []).map((r) => r.club)].filter(Boolean))];
  const statuses = activeTab === 'athlete_records' ? ['Actif', 'Suspendu'] : ['Approuvé', 'En attente', 'Refusé'];

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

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
              <span><span className="font-semibold text-slate-900">{activeFailed || activeLoading ? '—' : activeRows.length}</span> enregistrement(s) trouvé(s)</span>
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
              disabled={exportStatus === 'loading'}
              className="flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors"
            >
              {exportStatus === 'loading' ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileSpreadsheet className="w-4 h-4" />}
              Export CSV
            </button>
            <button
              onClick={() => handleExport('pdf')}
              disabled={exportStatus === 'loading'}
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
          {activeLoading ? (
            <div className="flex flex-col items-center justify-center py-16 text-slate-400">
              <Loader2 className="w-8 h-8 mb-3 animate-spin" />
              <p className="text-sm font-medium">Chargement des données…</p>
            </div>
          ) : activeFailed ? (
            <div className="flex flex-col items-center justify-center py-16 text-red-500">
              <AlertCircle className="w-10 h-10 mb-3 opacity-70" />
              <p className="text-sm font-medium">Impossible de charger les données de cet onglet.</p>
            </div>
          ) : activeRows.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-slate-400">
              <Search className="w-10 h-10 mb-3 opacity-40" />
              <p className="text-sm font-medium">Aucune donnée disponible</p>
              {Object.values(filters).some(Boolean) && (
                <button onClick={resetFilters} className="mt-3 text-xs text-[#1e3a5f] hover:underline font-medium">Réinitialiser les filtres</button>
              )}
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
