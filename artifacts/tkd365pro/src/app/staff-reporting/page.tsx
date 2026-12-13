'use client';
import React, { useState, useCallback, useEffect } from 'react';
import TopBar from '@/components/TopBar';
import { Trophy, Users, Shield, Download, Filter, FileText, FileSpreadsheet, CheckCircle2, AlertCircle, Loader2, RefreshCw, ChevronDown, BarChart2, ClipboardList, Search, X,  } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useToast, ToastContainer } from '@/components/ui/Toast';

import { useStaffGuard } from '@/hooks/useStaffGuard';

// ─── Types ────────────────────────────────────────────────────────────────────

type ReportSection = 'competitions' | 'athletes' | 'judges' | 'registrations';
type ExportFormat = 'csv' | 'pdf';
type ExportStatus = 'idle' | 'loading' | 'done' | 'error';

interface Filters {
  dateFrom: string;
  dateTo: string;
  status: string;
  type: string;
  search: string;
}

// ─── CSV / PDF Helpers ────────────────────────────────────────────────────────

function escapeCSV(val: unknown): string {
  const str = val == null ? '' : String(val);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function rowsToCSV(headers: string[], rows: Record<string, unknown>[]): string {
  const head = headers.map(escapeCSV).join(',');
  const body = rows.map((r) => headers.map((h) => escapeCSV(r[h])).join(',')).join('\n');
  return `${head}\n${body}`;
}

function downloadCSV(filename: string, content: string) {
  const blob = new Blob(['\uFEFF' + content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function downloadPDF(title: string, headers: string[], rows: Record<string, unknown>[], dateRange?: string) {
  const tableRows = rows
    .map((r) => `<tr>${headers.map((h) => `<td>${r[h] ?? ''}</td>`).join('')}</tr>`)
    .join('');
  const html = `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8"/>
  <title>${title}</title>
  <style>
    body { font-family: Arial, sans-serif; font-size: 11px; margin: 20px; color: #1e293b; }
    h1 { font-size: 16px; margin-bottom: 4px; }
    p.meta { font-size: 10px; color: #64748b; margin-bottom: 16px; }
    table { width: 100%; border-collapse: collapse; }
    th { background: #f1f5f9; text-align: left; padding: 6px 8px; border: 1px solid #cbd5e1; font-size: 10px; text-transform: uppercase; letter-spacing: 0.05em; }
    td { padding: 5px 8px; border: 1px solid #e2e8f0; }
    tr:nth-child(even) td { background: #f8fafc; }
    @media print { body { margin: 0; } }
  </style>
</head>
<body>
  <h1>${title}</h1>
  <p class="meta">Généré le ${new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })}${dateRange ? ` — Période : ${dateRange}` : ''} — TKD365</p>
  <table>
    <thead><tr>${headers.map((h) => `<th>${h}</th>`).join('')}</tr></thead>
    <tbody>${tableRows}</tbody>
  </table>
  <script>window.onload = () => { window.print(); }<\/script>
</body>
</html>`;
  const blob = new Blob([html], { type: 'text/html;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  window.open(url, '_blank');
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

function formatDateRange(from: string, to: string): string {
  if (!from && !to) return '';
  if (from && to) return `${from} → ${to}`;
  if (from) return `Depuis ${from}`;
  return `Jusqu'au ${to}`;
}

// ─── Mock Fallback Data (removed — data comes from Supabase) ─────────────────

const MOCK_DATA: Record<ReportSection, Record<string, unknown>[]> = {
  competitions: [],
  athletes: [],
  judges: [],
  registrations: [],
};

// ─── Section Config ───────────────────────────────────────────────────────────

const SECTIONS: { key: ReportSection; label: string; icon: React.ReactNode; color: string; accent: string; badge: string; description: string }[] = [
  { key: 'competitions', label: 'Compétitions', icon: <Trophy size={20} className="text-primary-600" />, color: 'text-primary-700', accent: 'bg-primary-500', badge: 'bg-primary-100 text-primary-700', description: 'Liste des compétitions avec statuts, participants et catégories' },
  { key: 'athletes', label: 'Athlètes', icon: <Users size={20} className="text-secondary-600" />, color: 'text-secondary-700', accent: 'bg-secondary-500', badge: 'bg-secondary-100 text-secondary-700', description: 'Base de données athlètes avec licences, clubs et catégories' },
  { key: 'judges', label: 'Juges', icon: <Shield size={20} className="text-blue-600" />, color: 'text-blue-700', accent: 'bg-blue-500', badge: 'bg-blue-100 text-blue-700', description: 'Profils juges avec grades, certifications et affectations' },
  { key: 'registrations', label: 'Inscriptions', icon: <ClipboardList size={20} className="text-purple-600" />, color: 'text-purple-700', accent: 'bg-purple-500', badge: 'bg-purple-100 text-purple-700', description: 'Inscriptions aux événements avec statuts et paiements' },
];

const HEADERS: Record<ReportSection, string[]> = {
  competitions: ['Nom', 'Type', 'Date début', 'Date fin', 'Lieu', 'Participants', 'Catégories', 'Statut', 'Organisateur'],
  athletes: ['Licence', 'Nom complet', 'Club', 'Ligue', 'Ceinture', 'Catégorie', 'Genre', 'Statut', 'Date naissance', 'Inscriptions'],
  judges: ['Nom', 'Grade', 'Spécialité', 'Licence', 'Club', 'Certifications', 'Affectations', 'Conflits actifs', 'Statut', 'Expiration cert.'],
  registrations: ['Compétition', 'Athlète', 'Licence', 'Club', 'Catégorie', 'Type', 'Statut', 'Paiement', 'Date inscription', 'Montant'],
};

// ─── Main Component ───────────────────────────────────────────────────────────

export default function StaffReportingPage() {
  const { showToast } = useToast();
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard();
  const supabase = createClient();

  const [activeSection, setActiveSection] = useState<ReportSection>('competitions');
  const [filters, setFilters] = useState<Filters>({ dateFrom: '', dateTo: '', status: '', type: '', search: '' });
  const [showFilters, setShowFilters] = useState(false);
  const [exportStatus, setExportStatus] = useState<Record<ReportSection, ExportStatus>>({
    competitions: 'idle', athletes: 'idle', judges: 'idle', registrations: 'idle',
  });
  const [previewData, setPreviewData] = useState<Record<string, unknown>[]>([]);
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);
  const [kpiStats, setKpiStats] = useState({ competitions: 0, athletes: 0, judges: 0, registrations: 0 });

  // Load KPI counts on mount
  useEffect(() => {
    const loadKpis = async () => {
      const [compRes, athRes, judgeRes, regRes] = await Promise.all([
        supabase.from('competitions').select('id', { count: 'exact', head: true }),
        supabase.from('athletes').select('id', { count: 'exact', head: true }),
        supabase.from('judge_profiles').select('id', { count: 'exact', head: true }),
        supabase.from('event_registrations').select('id', { count: 'exact', head: true }),
      ]);
      setKpiStats({
        competitions: compRes.count ?? 0,
        athletes: athRes.count ?? 0,
        judges: judgeRes.count ?? 0,
        registrations: regRes.count ?? 0,
      });
    };
    loadKpis();
  }, [supabase]);

  // ── Filter helpers ──────────────────────────────────────────────────────────

  const applyFilters = useCallback((data: Record<string, unknown>[], section: ReportSection): Record<string, unknown>[] => {
    return data.filter((row) => {
      // Date range filter
      if (filters.dateFrom || filters.dateTo) {
        const dateKey = section === 'registrations' ? 'Date inscription' : 'Date début';
        const rowDate = row[dateKey] as string | undefined;
        if (rowDate) {
          if (filters.dateFrom && rowDate < filters.dateFrom) return false;
          if (filters.dateTo && rowDate > filters.dateTo) return false;
        }
      }
      // Status filter
      if (filters.status) {
        const statut = (row['Statut'] as string | undefined) ?? '';
        if (!statut.toLowerCase().includes(filters.status.toLowerCase())) return false;
      }
      // Type filter
      if (filters.type) {
        const type = (row['Type'] as string | undefined) ?? '';
        if (!type.toLowerCase().includes(filters.type.toLowerCase())) return false;
      }
      // Search filter
      if (filters.search) {
        const q = filters.search.toLowerCase();
        return Object.values(row).some((v) => String(v ?? '').toLowerCase().includes(q));
      }
      return true;
    });
  }, [filters]);

  // ── Load preview ────────────────────────────────────────────────────────────

  const loadPreview = useCallback(async (section: ReportSection) => {
    setIsLoadingPreview(true);
    try {
      let rows: Record<string, unknown>[] = [];

      if (section === 'competitions') {
        const { data } = await supabase.from('competitions').select('name,competition_type:comp_type,start_date:date_start,end_date:date_end,venue,status,max_participants:capacity').order('date_start', { ascending: false }).limit(50);
        if (data && data.length > 0) {
          rows = data.map((d) => ({
            'Nom': d.name, 'Type': d.competition_type ?? '—', 'Date début': d.start_date ?? '—',
            'Date fin': d.end_date ?? '—', 'Lieu': d.venue ?? '—', 'Participants': d.max_participants ?? 0,
            'Catégories': '—', 'Statut': d.status ?? '—', 'Organisateur': '—',
          }));
        }
      } else if (section === 'athletes') {
        const { data } = await supabase.from('athletes').select('license_number:license_no,full_name:name,club,belt_rank:belt,weight_category:category,status').limit(50);
        if (data && data.length > 0) {
          rows = data.map((d) => ({
            'Licence': d.license_number ?? '—', 'Nom complet': d.full_name ?? '—', 'Club': d.club ?? '—',
            'Ligue': '—', 'Ceinture': d.belt_rank ?? '—', 'Catégorie': d.weight_category ?? '—',
            'Genre': '—', 'Statut': d.status ?? 'Actif', 'Date naissance': '—', 'Inscriptions': 0,
          }));
        }
      } else if (section === 'judges') {
        const { data } = await supabase.from('judge_profiles').select('full_name,judge_grade,specialization,license_number,club_name:club_affiliation,is_active').limit(50);
        if (data && data.length > 0) {
          rows = data.map((d) => ({
            'Nom': d.full_name ?? '—', 'Grade': d.judge_grade ?? '—', 'Spécialité': d.specialization ?? '—',
            'Licence': d.license_number ?? '—', 'Club': d.club_name ?? '—', 'Certifications': 0,
            'Affectations': 0, 'Conflits actifs': 0, 'Statut': d.is_active ? 'Actif' : 'Inactif', 'Expiration cert.': '—',
          }));
        }
      } else if (section === 'registrations') {
        const { data } = await supabase.from('event_registrations').select('athlete_name:full_name,license_number,club_name,category:weight_category,registration_status,created_at').limit(50);
        if (data && data.length > 0) {
          rows = data.map((d) => ({
            'Compétition': '—', 'Athlète': d.athlete_name ?? '—', 'Licence': d.license_number ?? '—',
            'Club': d.club_name ?? '—', 'Catégorie': d.category ?? '—', 'Type': '—',
            'Statut': d.registration_status ?? '—', 'Paiement': d.payment_status ?? '—',
            'Date inscription': d.created_at ? d.created_at.substring(0, 10) : '—', 'Montant': '—',
          }));
        }
      }

      if (rows.length === 0) rows = MOCK_DATA[section];
      setPreviewData(applyFilters(rows, section));
    } catch {
      setPreviewData(applyFilters(MOCK_DATA[section], section));
    } finally {
      setIsLoadingPreview(false);
    }
  }, [supabase, applyFilters]);

  // ── Section change ──────────────────────────────────────────────────────────

  const handleSectionChange = (section: ReportSection) => {
    setActiveSection(section);
    loadPreview(section);
  };

  // ── Export ──────────────────────────────────────────────────────────────────

  const handleExport = useCallback(async (format: ExportFormat) => {
    setExportStatus((prev) => ({ ...prev, [activeSection]: 'loading' }));
    try {
      let rows = applyFilters(MOCK_DATA[activeSection], activeSection);
      const headers = HEADERS[activeSection];
      const sectionLabel = SECTIONS.find((s) => s.key === activeSection)?.label ?? activeSection;
      const dateRange = formatDateRange(filters.dateFrom, filters.dateTo);
      const filename = `rapport_${activeSection}_${new Date().toISOString().substring(0, 10)}`;

      if (format === 'csv') {
        downloadCSV(`${filename}.csv`, rowsToCSV(headers, rows));
        showToast(`Export CSV "${sectionLabel}" téléchargé`, 'success');
      } else {
        downloadPDF(`Rapport — ${sectionLabel}`, headers, rows, dateRange || undefined);
        showToast(`Rapport PDF "${sectionLabel}" ouvert pour impression`, 'success');
      }
      setExportStatus((prev) => ({ ...prev, [activeSection]: 'done' }));
      setTimeout(() => setExportStatus((prev) => ({ ...prev, [activeSection]: 'idle' })), 3000);
    } catch {
      setExportStatus((prev) => ({ ...prev, [activeSection]: 'error' }));
      showToast('Erreur lors de l\'export', 'error');
    }
  }, [activeSection, filters, applyFilters, showToast]);

  const handleRefresh = () => loadPreview(activeSection);

  const clearFilters = () => {
    setFilters({ dateFrom: '', dateTo: '', status: '', type: '', search: '' });
  };

  const activeConfig = SECTIONS.find((s) => s.key === activeSection)!;
  const currentStatus = exportStatus[activeSection];
  const filteredPreview = applyFilters(previewData, activeSection);

  const statusOptions: Record<ReportSection, string[]> = {
    competitions: ['En cours', 'À venir', 'Terminée', 'Annulée'],
    athletes: ['Actif', 'Inactif', 'Suspendu'],
    judges: ['Actif', 'Inactif'],
    registrations: ['Approuvé', 'En attente', 'Refusé'],
  };

  const typeOptions: Record<ReportSection, string[]> = {
    competitions: ['Kyorugi', 'Poomsae', 'Casse'],
    athletes: ['H', 'F'],
    judges: ['Kyorugi', 'Poomsae', 'Kyorugi & Poomsae'],
    registrations: ['Kyorugi', 'Poomsae', 'Casse'],
  };

  return (
    <div className="min-h-screen bg-gray-50">
      <TopBar />
      <ToastContainer />

      <div className="max-w-screen-xl mx-auto px-4 sm:px-6 py-8">

        {/* ── Header ── */}
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-xl bg-primary-600 flex items-center justify-center">
              <BarChart2 size={20} className="text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-700 text-navy-900">Rapports Staff</h1>
              <p className="text-sm text-navy-500">Export CSV & PDF — Compétitions, Athlètes, Juges, Inscriptions</p>
            </div>
          </div>
        </div>

        {/* ── KPI Row ── */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-8">
          {[
            { label: 'Compétitions', value: kpiStats.competitions, icon: <Trophy size={18} className="text-primary-500" />, bg: 'bg-primary-50' },
            { label: 'Athlètes', value: kpiStats.athletes, icon: <Users size={18} className="text-secondary-500" />, bg: 'bg-secondary-50' },
            { label: 'Juges', value: kpiStats.judges, icon: <Shield size={18} className="text-blue-500" />, bg: 'bg-blue-50' },
            { label: 'Inscriptions', value: kpiStats.registrations, icon: <ClipboardList size={18} className="text-purple-500" />, bg: 'bg-purple-50' },
          ].map((kpi) => (
            <div key={kpi.label} className="bg-white rounded-2xl border border-navy-100 p-4 flex items-center gap-3 card-shadow">
              <div className={`w-10 h-10 rounded-xl ${kpi.bg} flex items-center justify-center flex-shrink-0`}>
                {kpi.icon}
              </div>
              <div>
                <p className="text-xl font-700 text-navy-900">{kpi.value > 0 ? kpi.value : '—'}</p>
                <p className="text-xs font-600 text-navy-700 leading-tight">{kpi.label}</p>
              </div>
            </div>
          ))}
        </div>

        {/* ── Section Tabs ── */}
        <div className="flex flex-wrap gap-2 mb-6">
          {SECTIONS.map((s) => (
            <button
              key={s.key}
              onClick={() => handleSectionChange(s.key)}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-600 border transition-all duration-150 ${
                activeSection === s.key
                  ? 'bg-white border-navy-200 text-navy-900 card-shadow'
                  : 'bg-white border-navy-100 text-navy-500 hover:border-navy-200 hover:text-navy-700'
              }`}
            >
              {s.icon}
              {s.label}
              {activeSection === s.key && (
                <span className={`text-xs px-2 py-0.5 rounded-full font-600 ${s.badge}`}>
                  {filteredPreview.length}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* ── Main Panel ── */}
        <div className="bg-white rounded-2xl border border-navy-100 card-shadow overflow-hidden">

          {/* Panel Header */}
          <div className={`h-1 w-full ${activeConfig.accent}`} />
          <div className="p-6 border-b border-navy-100">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className={`text-lg font-700 ${activeConfig.color}`}>{activeConfig.label}</h2>
                <p className="text-sm text-navy-500 mt-0.5">{activeConfig.description}</p>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  onClick={() => setShowFilters((v) => !v)}
                  className={`flex items-center gap-2 px-3 py-2 rounded-xl text-sm font-600 border transition-all ${showFilters ? 'bg-navy-50 border-navy-300 text-navy-700' : 'bg-white border-navy-200 text-navy-600 hover:bg-navy-50'}`}
                >
                  <Filter size={15} />
                  Filtres
                  <ChevronDown size={13} className={`transition-transform ${showFilters ? 'rotate-180' : ''}`} />
                </button>
                <button
                  onClick={handleRefresh}
                  className="flex items-center gap-2 px-3 py-2 rounded-xl text-sm font-600 border border-navy-200 bg-white text-navy-600 hover:bg-navy-50 transition-all"
                >
                  <RefreshCw size={15} />
                  Actualiser
                </button>
                <button
                  onClick={() => handleExport('csv')}
                  disabled={currentStatus === 'loading'}
                  className="flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-600 bg-green-600 text-white hover:bg-green-700 disabled:opacity-60 transition-all"
                >
                  {currentStatus === 'loading' ? <Loader2 size={15} className="animate-spin" /> : <FileSpreadsheet size={15} />}
                  CSV
                </button>
                <button
                  onClick={() => handleExport('pdf')}
                  disabled={currentStatus === 'loading'}
                  className="flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-600 bg-red-600 text-white hover:bg-red-700 disabled:opacity-60 transition-all"
                >
                  {currentStatus === 'loading' ? <Loader2 size={15} className="animate-spin" /> : <FileText size={15} />}
                  PDF
                </button>
              </div>
            </div>

            {/* Export status feedback */}
            {currentStatus === 'done' && (
              <div className="mt-3 flex items-center gap-2 text-sm text-green-600 font-600">
                <CheckCircle2 size={15} /> Export réussi
              </div>
            )}
            {currentStatus === 'error' && (
              <div className="mt-3 flex items-center gap-2 text-sm text-red-500 font-600">
                <AlertCircle size={15} /> Erreur lors de l&apos;export
              </div>
            )}
          </div>

          {/* ── Filters Panel ── */}
          {showFilters && (
            <div className="p-5 bg-navy-50 border-b border-navy-100">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                {/* Search */}
                <div className="relative lg:col-span-2">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                  <input
                    type="text"
                    placeholder="Rechercher..."
                    value={filters.search}
                    onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
                    className="w-full pl-8 pr-3 py-2 text-sm border border-navy-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-primary-300"
                  />
                </div>
                {/* Date From */}
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1">Date début</label>
                  <input
                    type="date"
                    value={filters.dateFrom}
                    onChange={(e) => setFilters((f) => ({ ...f, dateFrom: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-navy-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-primary-300"
                  />
                </div>
                {/* Date To */}
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1">Date fin</label>
                  <input
                    type="date"
                    value={filters.dateTo}
                    onChange={(e) => setFilters((f) => ({ ...f, dateTo: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-navy-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-primary-300"
                  />
                </div>
                {/* Status */}
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1">Statut</label>
                  <select
                    value={filters.status}
                    onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-navy-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-primary-300"
                  >
                    <option value="">Tous</option>
                    {statusOptions[activeSection].map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
              </div>
              <div className="flex items-center justify-between mt-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 flex-1">
                  <div className="lg:col-span-2" />
                  <div />
                  <div />
                  <div>
                    <label className="block text-xs font-600 text-navy-600 mb-1">Type</label>
                    <select
                      value={filters.type}
                      onChange={(e) => setFilters((f) => ({ ...f, type: e.target.value }))}
                      className="w-full px-3 py-2 text-sm border border-navy-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-primary-300"
                    >
                      <option value="">Tous</option>
                      {typeOptions[activeSection].map((t) => <option key={t} value={t}>{t}</option>)}
                    </select>
                  </div>
                </div>
                <button
                  onClick={clearFilters}
                  className="ml-4 flex items-center gap-1 text-xs font-600 text-navy-500 hover:text-red-500 transition-colors mt-5"
                >
                  <X size={13} /> Effacer
                </button>
              </div>
              {(filters.dateFrom || filters.dateTo || filters.status || filters.type || filters.search) && (
                <div className="mt-2 flex items-center gap-2 text-xs text-navy-500">
                  <Filter size={12} />
                  <span>{filteredPreview.length} résultat(s) après filtrage</span>
                  {(filters.dateFrom || filters.dateTo) && (
                    <span className="px-2 py-0.5 bg-primary-100 text-primary-700 rounded-full font-600">
                      {formatDateRange(filters.dateFrom, filters.dateTo)}
                    </span>
                  )}
                </div>
              )}
            </div>
          )}

          {/* ── Data Preview Table ── */}
          <div className="overflow-x-auto">
            {isLoadingPreview ? (
              <div className="flex items-center justify-center py-16 gap-3 text-navy-500">
                <Loader2 size={20} className="animate-spin" />
                <span className="text-sm font-500">Chargement des données…</span>
              </div>
            ) : filteredPreview.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-navy-400">
                <Download size={32} className="mb-3 opacity-40" />
                <p className="text-sm font-500">Aucune donnée pour les filtres sélectionnés</p>
              </div>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-navy-50 border-b border-navy-100">
                    {HEADERS[activeSection].map((h) => (
                      <th key={h} className="text-left px-4 py-3 text-xs font-700 text-navy-600 uppercase tracking-wide whitespace-nowrap">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filteredPreview.map((row, i) => (
                    <tr key={i} className={`border-b border-navy-50 hover:bg-navy-50 transition-colors ${i % 2 === 0 ? '' : 'bg-gray-50/50'}`}>
                      {HEADERS[activeSection].map((h) => {
                        const val = row[h];
                        const isStatus = h === 'Statut';
                        const isPaiement = h === 'Paiement';
                        const statusColors: Record<string, string> = {
                          'Actif': 'bg-green-100 text-green-700',
                          'Approuvé': 'bg-green-100 text-green-700',
                          'Payé': 'bg-green-100 text-green-700',
                          'Terminée': 'bg-gray-100 text-gray-600',
                          'En cours': 'bg-blue-100 text-blue-700',
                          'À venir': 'bg-yellow-100 text-yellow-700',
                          'En attente': 'bg-yellow-100 text-yellow-700',
                          'Inactif': 'bg-gray-100 text-gray-500',
                          'Refusé': 'bg-red-100 text-red-600',
                          'Remboursé': 'bg-orange-100 text-orange-600',
                          'Annulée': 'bg-red-100 text-red-600',
                        };
                        const badge = (isStatus || isPaiement) && val ? statusColors[String(val)] : null;
                        return (
                          <td key={h} className="px-4 py-3 text-navy-700 whitespace-nowrap">
                            {badge ? (
                              <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-600 ${badge}`}>{String(val)}</span>
                            ) : (
                              <span>{String(val ?? '—')}</span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {/* Table Footer */}
          {filteredPreview.length > 0 && (
            <div className="px-6 py-3 border-t border-navy-100 flex items-center justify-between bg-navy-50/50">
              <span className="text-xs text-navy-500 font-500">{filteredPreview.length} enregistrement(s)</span>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => handleExport('csv')}
                  disabled={currentStatus === 'loading'}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-600 bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-60 transition-all"
                >
                  <FileSpreadsheet size={13} /> Exporter CSV
                </button>
                <button
                  onClick={() => handleExport('pdf')}
                  disabled={currentStatus === 'loading'}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-600 bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-60 transition-all"
                >
                  <FileText size={13} /> Exporter PDF
                </button>
              </div>
            </div>
          )}
        </div>

        {/* ── All Sections Quick Export ── */}
        <div className="mt-8">
          <h2 className="text-base font-700 text-navy-800 mb-4">Export rapide — Toutes les sections</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {SECTIONS.map((s) => {
              const st = exportStatus[s.key];
              return (
                <div key={s.key} className="bg-white rounded-2xl border border-navy-100 overflow-hidden card-shadow">
                  <div className={`h-1 w-full ${s.accent}`} />
                  <div className="p-5">
                    <div className="flex items-center gap-3 mb-3">
                      <div className="w-9 h-9 rounded-xl bg-navy-50 flex items-center justify-center">{s.icon}</div>
                      <div>
                        <p className={`font-700 text-sm ${s.color}`}>{s.label}</p>
                        <span className={`text-xs font-600 px-2 py-0.5 rounded-full ${s.badge}`}>
                          {MOCK_DATA[s.key].length} entrées
                        </span>
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <button
                        onClick={() => {
                          setExportStatus((prev) => ({ ...prev, [s.key]: 'loading' }));
                          let rows = MOCK_DATA[s.key];
                          const headers = HEADERS[s.key];
                          downloadCSV(`rapport_${s.key}_${new Date().toISOString().substring(0, 10)}.csv`, rowsToCSV(headers, rows));
                          showToast(`CSV "${s.label}" téléchargé`, 'success');
                          setExportStatus((prev) => ({ ...prev, [s.key]: 'done' }));
                          setTimeout(() => setExportStatus((prev) => ({ ...prev, [s.key]: 'idle' })), 3000);
                        }}
                        disabled={st === 'loading'}
                        className="flex-1 flex items-center justify-center gap-1.5 py-2 text-xs font-600 bg-green-50 text-green-700 border border-green-200 rounded-xl hover:bg-green-100 disabled:opacity-60 transition-all"
                      >
                        {st === 'loading' ? <Loader2 size={12} className="animate-spin" /> : <FileSpreadsheet size={12} />}
                        CSV
                      </button>
                      <button
                        onClick={() => {
                          setExportStatus((prev) => ({ ...prev, [s.key]: 'loading' }));
                          let rows = MOCK_DATA[s.key];
                          const headers = HEADERS[s.key];
                          downloadPDF(`Rapport — ${s.label}`, headers, rows);
                          showToast(`PDF "${s.label}" ouvert`, 'success');
                          setExportStatus((prev) => ({ ...prev, [s.key]: 'done' }));
                          setTimeout(() => setExportStatus((prev) => ({ ...prev, [s.key]: 'idle' })), 3000);
                        }}
                        disabled={st === 'loading'}
                        className="flex-1 flex items-center justify-center gap-1.5 py-2 text-xs font-600 bg-red-50 text-red-700 border border-red-200 rounded-xl hover:bg-red-100 disabled:opacity-60 transition-all"
                      >
                        {st === 'loading' ? <Loader2 size={12} className="animate-spin" /> : <FileText size={12} />}
                        PDF
                      </button>
                    </div>
                    {st === 'done' && (
                      <p className="mt-2 text-xs text-green-600 font-600 flex items-center gap-1">
                        <CheckCircle2 size={11} /> Exporté
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

      </div>
    </div>
  );
}
