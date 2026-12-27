'use client';
import { withStandardFooterText } from '@/lib/footerBranding';
import React, { useState, useCallback, useEffect, useRef } from 'react';
import TopBar from '@/components/TopBar';
import localities from '@/data/cote-ivoire-localities.json';
import { Trophy, MapPin, TrendingUp, DollarSign, Download, FileSpreadsheet, FileText, Loader2, CheckCircle2, AlertCircle, Filter, Calendar, Banknote, ChevronDown,  } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import Icon from '@/components/ui/AppIcon';
import { getAnnualSeasonLabel, getAnnualSeasonOptions, getCurrentSeasonYear, useCurrentSeasonYear } from '@/lib/annualSeason';
import { openPrintWindow, PRINT_BLOCKED_MESSAGE } from '@/lib/printWindow';


// ─── Types ────────────────────────────────────────────────────────────────────

type ExportFormat = 'csv' | 'pdf';
type ExportStatus = 'idle' | 'loading' | 'done' | 'error';
type TabId = 'competition' | 'regional' | 'progression' | 'financial';

interface FilterState {
  season: string;
  dateFrom: string;
  dateTo: string;
  region: string;
  category: string;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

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

function downloadPDF(filename: string, title: string, headers: string[], rows: Record<string, unknown>[], subtitle?: string): boolean {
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
    .brand { margin-bottom: 8px; text-align: center; font-size: 10px; font-weight: 700; color: #64748b; }
    .header { border-bottom: 2px solid #1e3a5f; padding-bottom: 12px; margin-bottom: 16px; }
    h1 { font-size: 16px; margin: 0 0 4px; color: #1e3a5f; }
    .subtitle { font-size: 10px; color: #64748b; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; }
    th { background: #1e3a5f; color: #fff; text-align: left; padding: 7px 8px; font-size: 10px; text-transform: uppercase; letter-spacing: 0.05em; }
    td { padding: 5px 8px; border-bottom: 1px solid #e2e8f0; }
    tr:nth-child(even) td { background: #f8fafc; }
    .footer { margin-top: 20px; font-size: 9px; color: #94a3b8; text-align: center; }
    @media print { body { margin: 0; } }
  </style>
</head>
<body>
  <div class="brand">TKD365 pro — Fédération</div>
  <div class="header">
    <h1>${title}</h1>
    <div class="subtitle">${subtitle ?? ''} — Généré le ${new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })}</div>
  </div>
  <table>
    <thead><tr>${headers.map((h) => `<th>${h}</th>`).join('')}</tr></thead>
    <tbody>${tableRows}</tbody>
  </table>
  <div class="footer">${withStandardFooterText('Rapport Fédéral Agrégé — Confidentiel')}</div>
  <script>window.onload = () => { window.print(); }<\/script>
</body>
</html>`;

  return openPrintWindow(html);
  void filename;
}

// ─── Tab Config ───────────────────────────────────────────────────────────────

const TABS: { id: TabId; label: string; icon: React.ReactNode; color: string; accent: string; borderColor: string }[] = [
  { id: 'competition', label: 'Résumés Compétitions', icon: <Trophy size={16} />, color: 'text-amber-400', accent: 'bg-amber-500', borderColor: 'border-amber-500/30' },
  { id: 'regional', label: 'Performance Régionale', icon: <MapPin size={16} />, color: 'text-blue-400', accent: 'bg-blue-500', borderColor: 'border-blue-500/30' },
  { id: 'progression', label: 'Progression Athlètes', icon: <TrendingUp size={16} />, color: 'text-emerald-400', accent: 'bg-emerald-500', borderColor: 'border-emerald-500/30' },
  { id: 'financial', label: 'Réconciliation Financière', icon: <DollarSign size={16} />, color: 'text-violet-400', accent: 'bg-violet-500', borderColor: 'border-violet-500/30' },
];

// ─── Main Component ───────────────────────────────────────────────────────────

export default function AdminFederationExportsPage() {
  const currentSeasonYear = useCurrentSeasonYear();
  const seasonOptions = getAnnualSeasonOptions(currentSeasonYear);
  const previousCurrentSeasonYear = useRef(currentSeasonYear);
  const { addToast, toasts, removeToast } = useToast();
  const showToast = useCallback(
    (message: string, type: 'success' | 'error' | 'warning') => addToast(type, message),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const [activeTab, setActiveTab] = useState<TabId>('competition');
  const [exportStatuses, setExportStatuses] = useState<Record<string, ExportStatus>>({});
  const [filters, setFilters] = useState<FilterState>({
    season: String(getCurrentSeasonYear()),
    dateFrom: '',
    dateTo: '',
    region: '',
    category: '',
  });
  useEffect(() => {
    const previousYear = String(previousCurrentSeasonYear.current);
    setFilters((current) => current.season === previousYear
      ? { ...current, season: String(currentSeasonYear) }
      : current);
    previousCurrentSeasonYear.current = currentSeasonYear;
  }, [currentSeasonYear]);
  const [showFilters, setShowFilters] = useState(false);
  /** Rows per tab; null = not loaded yet or failed to load. */
  const [previewData, setPreviewData] = useState<Record<TabId, Record<string, unknown>[] | null>>({
    competition: null,
    regional: null,
    progression: null,
    financial: null,
  });
  const [loadErrors, setLoadErrors] = useState<Partial<Record<TabId, boolean>>>({});

  const setStatus = useCallback((key: string, status: ExportStatus) => {
    setExportStatuses((prev) => ({ ...prev, [key]: status }));
  }, []);

  // ─── Data fetchers (throw on error, [] when the table is empty) ──────────

  const fetchRows = useCallback(async (tab: TabId): Promise<Record<string, unknown>[]> => {
    const supabase = createClient();
    if (tab === 'competition') {
      const { data, error } = await supabase
        .from('competitions')
        .select('name, type:comp_type, start_date:date_start, end_date:date_end, location, max_participants:capacity, status')
        .order('date_start', { ascending: false })
        .limit(100);
      if (error) throw error;
      return (data ?? []).map((d) => ({
        'Compétition': d.name ?? '',
        'Type': d.type ?? '',
        'Date début': d.start_date ?? '',
        'Date fin': d.end_date ?? '',
        'Lieu': d.location ?? '',
        'Participants max': d.max_participants ?? '',
        'Statut': d.status ?? '',
      }));
    }
    if (tab === 'regional') {
      const { data, error } = await supabase
        .from('clubs')
        .select('region:district, name, status')
        .limit(200);
      if (error) throw error;
      return (data ?? []).map((d) => ({
        'Région': d.region ?? '',
        'Club': d.name ?? '',
        'Statut': d.status ?? '',
      }));
    }
    if (tab === 'progression') {
      const { data, error } = await supabase
        .from('user_profiles')
        .select('full_name, license_number:licence_no, role')
        .eq('role', 'athlete')
        .limit(200);
      if (error) throw error;
      return (data ?? []).map((d) => ({
        'Athlète': d.full_name ?? '',
        'Licence': d.license_number ?? '',
      }));
    }
    const { data, error } = await supabase
      .from('competition_invoices')
      .select('invoice_number, amount:total_amount, status:invoice_status, paid_at:payment_date, created_at, competitions(name)')
      .order('created_at', { ascending: false })
      .limit(200);
    if (error) throw error;
    return (data ?? []).map((d) => ({
      'Poste': (d.competitions as { name?: string } | null)?.name ?? d.invoice_number ?? '',
      'Montant (FCFA)': Math.round(Number(d.amount) || 0),
      'Statut': d.status ?? '',
      'Date paiement': d.paid_at ?? '',
      'Date création': d.created_at ?? '',
    }));
  }, []);

  useEffect(() => {
    let cancelled = false;
    const tabs: TabId[] = ['competition', 'regional', 'progression', 'financial'];
    Promise.all(
      tabs.map((t) => fetchRows(t).then((rows) => ({ t, rows, failed: false }), () => ({ t, rows: null, failed: true }))),
    ).then((res) => {
      if (cancelled) return;
      setPreviewData(Object.fromEntries(res.map((r) => [r.t, r.rows])) as Record<TabId, Record<string, unknown>[] | null>);
      setLoadErrors(Object.fromEntries(res.map((r) => [r.t, r.failed])));
    });
    return () => { cancelled = true; };
  }, [fetchRows]);

  // ─── Export Handler ──────────────────────────────────────────────────────

  const EXPORT_META: Record<TabId, { file: string; title: string; label: string }> = {
    competition: { file: 'résumés-compétitions', title: 'Résumés des Compétitions — Rapport Fédéral', label: 'Résumés Compétitions' },
    regional: { file: 'performance-régionale', title: 'Performance Régionale — Rapport Fédéral', label: 'Performance Régionale' },
    progression: { file: 'progression-athlètes', title: 'Progression des Athlètes — Rapport Fédéral', label: 'Progression Athlètes' },
    financial: { file: 'réconciliation-financière', title: 'Réconciliation Financière — Rapport Fédéral', label: 'Réconciliation Financière' },
  };

  const handleExport = useCallback(async (tab: TabId, format: ExportFormat) => {
    const key = `${tab}-${format}`;
    const meta = EXPORT_META[tab];
    setStatus(key, 'loading');
    try {
      const rows = await fetchRows(tab);
      if (rows.length === 0) {
        setStatus(key, 'idle');
        showToast(`Aucune donnée à exporter — ${meta.label}. Aucun fichier généré.`, 'warning');
        return;
      }
      const headers = Object.keys(rows[0]);
      if (format === 'csv') {
        downloadCSV(`${meta.file}-${filters.season}.csv`, rowsToCSV(headers, rows));
      } else {
        if (!downloadPDF(`${meta.file}.pdf`, meta.title, headers, rows, `Saison ${filters.season}`)) {
          setStatus(key, 'idle');
          showToast(PRINT_BLOCKED_MESSAGE, 'error');
          return;
        }
      }
      setStatus(key, 'done');
      showToast(`Export ${format.toUpperCase()} — ${meta.label} généré (${rows.length} lignes)`, 'success');
    } catch {
      setStatus(key, 'error');
      showToast('Erreur lors de l\'export : les données n\'ont pas pu être chargées', 'error');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchRows, filters.season, setStatus, showToast]);

  // ─── Preview Data & KPIs (real counts only) ──────────────────────────────

  const fmt = (n: number | null) => (n == null ? '—' : n.toLocaleString('fr-FR'));
  const comps = previewData.competition;
  const clubs = previewData.regional;
  const athletes = previewData.progression;
  const invoices = previewData.financial;
  const regionCount = clubs ? new Set(clubs.map((c) => c['Région']).filter(Boolean)).size : null;
  const invoiceTotal = invoices ? invoices.reduce((s, r) => s + (Number(r['Montant (FCFA)']) || 0), 0) : null;
  const summaryKPIs = [
    { label: 'Compétitions', value: fmt(comps ? comps.length : null), sub: comps ? `${comps.filter((c) => c['Statut'] === 'terminée').length} terminées` : 'données indisponibles', icon: Trophy, color: '#f59e0b', bg: 'from-amber-500/10 to-amber-600/5', border: 'border-amber-500/20' },
    { label: 'Régions couvertes', value: fmt(regionCount), sub: clubs ? `${clubs.length} clubs` : 'données indisponibles', icon: MapPin, color: '#3b82f6', bg: 'from-blue-500/10 to-blue-600/5', border: 'border-blue-500/20' },
    { label: 'Athlètes', value: fmt(athletes ? athletes.length : null), sub: athletes ? 'profils athlètes' : 'données indisponibles', icon: TrendingUp, color: '#10b981', bg: 'from-emerald-500/10 to-emerald-600/5', border: 'border-emerald-500/20' },
    { label: 'Montant facturé (FCFA)', value: fmt(invoiceTotal), sub: invoices ? `${invoices.length} factures` : 'données indisponibles', icon: Banknote, color: '#8b5cf6', bg: 'from-violet-500/10 to-violet-600/5', border: 'border-violet-500/20' },
  ];

  const countStatus = (st: string) => (comps ? comps.filter((c) => c['Statut'] === st).length : null);
  const tabStatsMap: Record<TabId, { label: string; value: string; color: string }[]> = {
    competition: [
      { label: 'Compétitions', value: fmt(comps ? comps.length : null), color: 'text-white' },
      { label: 'Terminées', value: fmt(countStatus('terminée')), color: 'text-amber-400' },
      { label: 'En cours', value: fmt(countStatus('en cours')), color: 'text-emerald-400' },
      { label: 'À venir', value: fmt(countStatus('à venir')), color: 'text-blue-400' },
    ],
    regional: [
      { label: 'Régions', value: fmt(regionCount), color: 'text-white' },
      { label: 'Clubs', value: fmt(clubs ? clubs.length : null), color: 'text-blue-400' },
    ],
    progression: [
      { label: 'Athlètes', value: fmt(athletes ? athletes.length : null), color: 'text-white' },
    ],
    financial: [
      { label: 'Factures', value: fmt(invoices ? invoices.length : null), color: 'text-white' },
      { label: 'Montant facturé (FCFA)', value: fmt(invoiceTotal), color: 'text-emerald-400' },
    ],
  };
  const tabStats = tabStatsMap[activeTab];

  const currentData = previewData[activeTab] ?? [];
  const currentFailed = !!loadErrors[activeTab];
  const currentHeaders = currentData.length > 0 ? Object.keys(currentData[0]) : [];
  const activeTabConfig = TABS.find((t) => t.id === activeTab)!;

  const csvKey = `${activeTab}-csv`;
  const pdfKey = `${activeTab}-pdf`;

  return (
    <div className="min-h-screen bg-slate-950">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-screen-xl mx-auto px-4 sm:px-6 py-8">

        {/* ── Header ── */}
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-500/20 to-violet-500/20 border border-amber-500/20 flex items-center justify-center">
              <Download size={20} className="text-amber-400" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-white tracking-tight">Exports Fédéraux Agrégés</h1>
              <p className="text-slate-400 text-sm mt-0.5">Rapports consolidés — Compétitions · Régions · Athlètes · Finances</p>
            </div>
          </div>
        </div>

        {/* ── KPI Summary ── */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          {summaryKPIs.map((kpi) => {
            const Icon = kpi.icon;
            return (
              <div key={kpi.label} className={`bg-gradient-to-br ${kpi.bg} border ${kpi.border} rounded-2xl p-4`}>
                <div className="flex items-center gap-2 mb-3">
                  <div className="w-8 h-8 rounded-lg bg-slate-800/60 flex items-center justify-center">
                    <Icon size={16} style={{ color: kpi.color }} />
                  </div>
                  <span className="text-xs text-slate-400 font-medium">{kpi.label}</span>
                </div>
                <div className="text-2xl font-bold text-white">{kpi.value}</div>
                <div className="text-xs text-slate-500 mt-1">{kpi.sub}</div>
              </div>
            );
          })}
        </div>

        {/* ── Filters Bar ── */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 mb-6">
          <div className="flex items-center justify-between gap-4 flex-wrap">
            <div className="flex items-center gap-3 flex-wrap">
              <div className="flex items-center gap-2 bg-slate-800 border border-slate-700 rounded-xl px-3 py-2">
                <Calendar size={14} className="text-slate-400" />
                <select
                  value={filters.season}
                  onChange={(e) => setFilters((f) => ({ ...f, season: e.target.value }))}
                  className="bg-transparent text-sm text-white focus:outline-none"
                >
                  {seasonOptions.map((year) => <option key={year} value={year}>{getAnnualSeasonLabel(year)}</option>)}
                </select>
              </div>

              <button
                onClick={() => setShowFilters((v) => !v)}
                className="flex items-center gap-2 bg-slate-800 border border-slate-700 hover:border-slate-600 rounded-xl px-3 py-2 text-sm text-slate-300 transition-colors"
              >
                <Filter size={14} />
                Filtres avancés
                <ChevronDown size={13} className={`transition-transform ${showFilters ? 'rotate-180' : ''}`} />
              </button>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-500">Aperçu :</span>
              <span className="text-xs font-semibold text-white">{currentData.length} lignes</span>
            </div>
          </div>

          {showFilters && (
            <div className="mt-4 pt-4 border-t border-slate-800 grid grid-cols-2 md:grid-cols-4 gap-3">
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Date début</label>
                <input
                  type="date"
                  value={filters.dateFrom}
                  onChange={(e) => setFilters((f) => ({ ...f, dateFrom: e.target.value }))}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-slate-500"
                />
              </div>
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Date fin</label>
                <input
                  type="date"
                  value={filters.dateTo}
                  onChange={(e) => setFilters((f) => ({ ...f, dateTo: e.target.value }))}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-slate-500"
                />
              </div>
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Région</label>
                <select
                  value={filters.region}
                  onChange={(e) => setFilters((f) => ({ ...f, region: e.target.value }))}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-slate-500"
                >
                  <option value="">Toutes les régions</option>
                  {localities.regions.map((region) => (
                    <option key={region} value={region}>{region}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Catégorie</label>
                <select
                  value={filters.category}
                  onChange={(e) => setFilters((f) => ({ ...f, category: e.target.value }))}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-slate-500"
                >
                  <option value="">Toutes catégories</option>
                  <option value="U12">U12</option>
                  <option value="U14">U14</option>
                  <option value="U16">U16</option>
                  <option value="U18">U18</option>
                  <option value="U21">U21</option>
                  <option value="Senior">Senior</option>
                  <option value="Vétéran">Vétéran</option>
                </select>
              </div>
            </div>
          )}
        </div>

        {/* ── Tabs ── */}
        <div className="flex gap-2 mb-6 overflow-x-auto pb-1">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium whitespace-nowrap transition-all ${
                activeTab === tab.id
                  ? 'bg-slate-800 border border-slate-600 text-white' :'text-slate-400 hover:text-slate-300 hover:bg-slate-900 border border-transparent'
              }`}
            >
              <span className={activeTab === tab.id ? tab.color : ''}>{tab.icon}</span>
              {tab.label}
            </button>
          ))}
        </div>

        {/* ── Report Panel ── */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">

          {/* Panel Header */}
          <div className={`border-b border-slate-800 p-5`}>
            <div className="flex items-center justify-between flex-wrap gap-4">
              <div className="flex items-center gap-3">
                <div className={`w-9 h-9 rounded-xl bg-slate-800 border ${activeTabConfig.borderColor} flex items-center justify-center`}>
                  <span className={activeTabConfig.color}>{activeTabConfig.icon}</span>
                </div>
                <div>
                  <h2 className="text-base font-semibold text-white">{activeTabConfig.label}</h2>
                  <p className="text-xs text-slate-400 mt-0.5">Saison {filters.season} · {currentData.length} enregistrements</p>
                </div>
              </div>

              {/* Export Buttons */}
              <div className="flex items-center gap-2">
                <button
                  onClick={() => handleExport(activeTab, 'csv')}
                  disabled={exportStatuses[csvKey] === 'loading'}
                  className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 disabled:cursor-not-allowed text-white text-sm font-medium px-4 py-2 rounded-xl transition-colors"
                >
                  {exportStatuses[csvKey] === 'loading' ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : exportStatuses[csvKey] === 'done' ? (
                    <CheckCircle2 size={14} />
                  ) : exportStatuses[csvKey] === 'error' ? (
                    <AlertCircle size={14} />
                  ) : (
                    <FileSpreadsheet size={14} />
                  )}
                  CSV
                </button>
                <button
                  onClick={() => handleExport(activeTab, 'pdf')}
                  disabled={exportStatuses[pdfKey] === 'loading'}
                  className="flex items-center gap-2 bg-rose-600 hover:bg-rose-500 disabled:opacity-60 disabled:cursor-not-allowed text-white text-sm font-medium px-4 py-2 rounded-xl transition-colors"
                >
                  {exportStatuses[pdfKey] === 'loading' ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : exportStatuses[pdfKey] === 'done' ? (
                    <CheckCircle2 size={14} />
                  ) : exportStatuses[pdfKey] === 'error' ? (
                    <AlertCircle size={14} />
                  ) : (
                    <FileText size={14} />
                  )}
                  PDF
                </button>
              </div>
            </div>
          </div>

          {/* Tab-specific summary stats (computed from the loaded rows) */}
          <div className="px-5 py-4 border-b border-slate-800/60">
            <div className="flex gap-6 flex-wrap">
              {tabStats.map((st) => (
                <div key={st.label} className="text-center">
                  <div className={`text-lg font-bold ${st.color}`}>{st.value}</div>
                  <div className="text-xs text-slate-400">{st.label}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Data Preview Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-800">
                  {currentHeaders.map((h) => (
                    <th key={h} className="text-left px-4 py-3 text-xs font-semibold text-slate-400 uppercase tracking-wider whitespace-nowrap">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {currentData.length === 0 && (
                  <tr>
                    <td className="px-4 py-10 text-center text-sm text-slate-500">
                      {previewData[activeTab] === null && !currentFailed
                        ? 'Chargement…'
                        : currentFailed
                          ? 'Impossible de charger ces données. Aucun export ne sera généré tant que la source est indisponible.'
                          : 'Aucune donnée disponible pour ce rapport.'}
                    </td>
                  </tr>
                )}
                {currentData.map((row, i) => (
                  <tr key={i} className="border-b border-slate-800/50 hover:bg-slate-800/30 transition-colors">
                    {currentHeaders.map((h) => {
                      const val = row[h];
                      const isStatus = h === 'Statut';
                      const statusColors: Record<string, string> = {
                        'Terminée': 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
                        'Réconcilié': 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
                        'En cours': 'bg-blue-500/10 text-blue-400 border-blue-500/20',
                        'Planifiée': 'bg-amber-500/10 text-amber-400 border-amber-500/20',
                        'À venir': 'bg-slate-500/10 text-slate-400 border-slate-500/20',
                      };
                      return (
                        <td key={h} className="px-4 py-3 text-slate-300 whitespace-nowrap">
                          {isStatus && typeof val === 'string' && statusColors[val] ? (
                            <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border ${statusColors[val]}`}>
                              {val}
                            </span>
                          ) : (
                            String(val ?? '')
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Footer */}
          <div className="px-5 py-3 border-t border-slate-800 flex items-center justify-between">
            <span className="text-xs text-slate-500">Aperçu des données · Saison {filters.season}</span>
            <div className="flex items-center gap-3">
              <button
                onClick={() => handleExport(activeTab, 'csv')}
                disabled={exportStatuses[csvKey] === 'loading'}
                className="flex items-center gap-1.5 text-xs text-emerald-400 hover:text-emerald-300 disabled:opacity-50 transition-colors"
              >
                <FileSpreadsheet size={12} />
                Télécharger CSV
              </button>
              <span className="text-slate-700">·</span>
              <button
                onClick={() => handleExport(activeTab, 'pdf')}
                disabled={exportStatuses[pdfKey] === 'loading'}
                className="flex items-center gap-1.5 text-xs text-rose-400 hover:text-rose-300 disabled:opacity-50 transition-colors"
              >
                <FileText size={12} />
                Imprimer PDF
              </button>
            </div>
          </div>
        </div>

        {/* ── All Reports Quick Export ── */}
        <div className="mt-6 bg-slate-900 border border-slate-800 rounded-2xl p-5">
          <div className="flex items-center justify-between flex-wrap gap-4">
            <div>
              <h3 className="text-sm font-semibold text-white">Export global — Tous les rapports</h3>
              <p className="text-xs text-slate-400 mt-0.5">Générer les 4 rapports fédéraux en une seule opération</p>
            </div>
            <div className="flex items-center gap-3">
              <button
                onClick={() => {
                  (['competition', 'regional', 'progression', 'financial'] as TabId[]).forEach((t) => handleExport(t, 'csv'));
                }}
                className="flex items-center gap-2 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white text-sm font-medium px-4 py-2 rounded-xl transition-colors"
              >
                <FileSpreadsheet size={14} className="text-emerald-400" />
                Tout exporter CSV
              </button>
              <button
                onClick={() => {
                  (['competition', 'regional', 'progression', 'financial'] as TabId[]).forEach((t) => handleExport(t, 'pdf'));
                }}
                className="flex items-center gap-2 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white text-sm font-medium px-4 py-2 rounded-xl transition-colors"
              >
                <FileText size={14} className="text-rose-400" />
                Tout exporter PDF
              </button>
            </div>
          </div>
        </div>

      </div>
    </div>
  );
}
