'use client';
import { withStandardFooterText } from '@/lib/footerBranding';
import React, { useState, useCallback, useEffect, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { Download, Trophy, FileText, FileSpreadsheet, Loader2, CheckCircle2, AlertCircle, Filter, ChevronDown, BarChart2, Medal, Target, Eye,  } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { getAnnualSeasonLabel, getAnnualSeasonOptions, getCurrentSeasonYear, useCurrentSeasonYear } from '@/lib/annualSeason';
import { openPrintWindow, PRINT_BLOCKED_MESSAGE } from '@/lib/printWindow';

// ─── Types ────────────────────────────────────────────────────────────────────

type ExportFormat = 'csv' | 'pdf';
type ExportStatus = 'idle' | 'loading' | 'done' | 'error';
type ActiveTab = 'results' | 'rankings' | 'metrics';

interface FilterState {
  season: string;
  discipline: string;
  category: string;
  dateFrom: string;
  dateTo: string;
  club: string;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function escapeCSV(val: unknown): string {
  const str = val == null ? '' : String(val);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) return `"${str.replace(/"/g, '""')}"`;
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
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

function downloadPDF(title: string, subtitle: string, headers: string[], rows: Record<string, unknown>[]): boolean {
  const tableRows = rows.map((r, i) => {
    const bg = i % 2 === 0 ? '#f8fafc' : '#ffffff';
    return `<tr>${headers.map((h) => `<td style="background:${bg};">${r[h] ?? ''}</td>`).join('')}</tr>`;
  }).join('');

  const html = `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"/><title>${title}</title>
<style>
  body{font-family:Arial,sans-serif;font-size:10px;margin:20px;color:#1e293b;}
  .header{border-bottom:3px solid #F97316;padding-bottom:12px;margin-bottom:16px;display:flex;flex-direction:column;align-items:stretch;gap:8px;}
  h1{font-size:15px;margin:0 0 3px;color:#0f172a;}
  .subtitle{font-size:9px;color:#64748b;}
  .badge{align-self:center;text-align:center;font-size:8px;font-weight:700;padding:2px 8px;border-radius:20px;background:#fff7ed;color:#ea580c;border:1px solid #fed7aa;}
  table{width:100%;border-collapse:collapse;margin-top:4px;}
  th{background:#0f172a;color:#fff;text-align:left;padding:6px 8px;font-size:9px;text-transform:uppercase;letter-spacing:0.06em;}
  td{padding:5px 8px;border-bottom:1px solid #e2e8f0;font-size:9px;}
  .footer{position:relative;margin-top:16px;font-size:8px;color:#94a3b8;display:flex;justify-content:flex-end;}
  .footer-brand{position:absolute;left:50%;transform:translateX(-50%);white-space:nowrap;}
  @media print{body{margin:0;}}
</style></head><body>
<div class="header">
  <div>
    <h1>${title}</h1>
    <div class="subtitle">${subtitle} — Généré le ${new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })}</div>
  </div>
  <span class="badge">TKD365 pro — Fédération</span>
</div>
<table>
  <thead><tr>${headers.map((h) => `<th>${h}</th>`).join('')}</tr></thead>
  <tbody>${tableRows}</tbody>
</table>
<div class="footer">
  <span class="footer-brand">${withStandardFooterText('Document Officiel Fédéral — Confidentiel')}</span>
  <span>Imprimé le ${new Date().toLocaleDateString('fr-FR')}</span>
</div>
<script>window.onload=()=>{window.print();}<\/script>
</body></html>`;

  return openPrintWindow(html);
}

// ─── Status Icon ──────────────────────────────────────────────────────────────

function StatusIcon({ status }: { status: ExportStatus }) {
  if (status === 'loading') return <Loader2 size={14} className="animate-spin text-primary-500 shrink-0" />;
  if (status === 'done') return <CheckCircle2 size={14} className="text-secondary-600 shrink-0" />;
  if (status === 'error') return <AlertCircle size={14} className="text-red-500 shrink-0" />;
  return null;
}

// ─── Export Button ────────────────────────────────────────────────────────────

interface ExportBtnProps {
  label: string;
  icon: React.ReactNode;
  onClick: () => void;
  disabled: boolean;
  variant: 'csv' | 'pdf';
}

function ExportBtn({ label, icon, onClick, disabled, variant }: ExportBtnProps) {
  const base = 'flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-600 transition-all duration-150 disabled:opacity-40 disabled:cursor-not-allowed border';
  const styles = {
    csv: 'bg-secondary-600 text-white border-secondary-600 hover:bg-secondary-700',
    pdf: 'bg-navy-800 text-white border-navy-800 hover:bg-navy-900',
  };
  return (
    <button onClick={onClick} disabled={disabled} className={`${base} ${styles[variant]}`}>
      {icon}
      {label}
    </button>
  );
}

// ─── Preview Table ────────────────────────────────────────────────────────────

function PreviewTable({ rows, maxRows = 5 }: { rows: Record<string, unknown>[]; maxRows?: number }) {
  if (!rows.length) return null;
  const headers = Object.keys(rows[0]);
  const preview = rows.slice(0, maxRows);
  return (
    <div className="overflow-x-auto rounded-xl border border-navy-100 mt-4">
      <table className="w-full text-xs">
        <thead>
          <tr className="bg-navy-800">
            {headers.map((h) => (
              <th key={h} className="text-left px-3 py-2.5 text-navy-200 font-600 uppercase tracking-wide text-[10px] whitespace-nowrap">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {preview.map((row, i) => (
            <tr key={i} className={i % 2 === 0 ? 'bg-white' : 'bg-navy-50'}>
              {headers.map((h) => (
                <td key={h} className="px-3 py-2 text-navy-700 whitespace-nowrap">{String(row[h] ?? '')}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length > maxRows && (
        <div className="px-4 py-2 bg-navy-50 border-t border-navy-100 text-xs text-navy-400 text-center">
          + {rows.length - maxRows} lignes supplémentaires dans l'export complet
        </div>
      )}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function AdminExportCenterPage() {
  const { addToast, removeToast, toasts } = useToast();
  const currentSeasonYear = useCurrentSeasonYear();
  const seasonOptions = getAnnualSeasonOptions(currentSeasonYear);
  const previousCurrentSeasonYear = useRef(currentSeasonYear);
  const showToast = useCallback(
    (message: string, type: 'success' | 'error' | 'warning') => addToast(type, message),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const [activeTab, setActiveTab] = useState<ActiveTab>('results');
  const [statuses, setStatuses] = useState<Record<string, ExportStatus>>({});
  const [showFilters, setShowFilters] = useState(false);
  const [previewTab, setPreviewTab] = useState<ActiveTab | null>(null);
  const [filters, setFilters] = useState<FilterState>({
    season: String(getCurrentSeasonYear()),
    discipline: '',
    category: '',
    dateFrom: '',
    dateTo: '',
    club: '',
  });
  useEffect(() => {
    const previousYear = String(previousCurrentSeasonYear.current);
    setFilters((current) => current.season === previousYear
      ? { ...current, season: String(currentSeasonYear) }
      : current);
    previousCurrentSeasonYear.current = currentSeasonYear;
  }, [currentSeasonYear]);

  const setStatus = useCallback((key: string, s: ExportStatus) => {
    setStatuses((prev) => ({ ...prev, [key]: s }));
  }, []);

  const filterRows = useCallback(<T extends Record<string, unknown>>(rows: T[]): T[] => {
    return rows.filter((r) => {
      if (filters.discipline && String(r['Discipline'] ?? '').toLowerCase() !== filters.discipline.toLowerCase()) return false;
      if (filters.club && !String(r['Club'] ?? '').toLowerCase().includes(filters.club.toLowerCase())) return false;
      return true;
    });
  }, [filters]);

  // ── Data fetchers (throw on error, [] when the table is empty) ─────────────

  const fetchRows = useCallback(async (tab: ActiveTab): Promise<Record<string, unknown>[]> => {
    const supabase = createClient();
    if (tab === 'results') {
      const { data, error } = await supabase
        .from('competition_final_results')
        .select('athlete_name, athlete_club, category_name, event_type, final_rank, total_score, created_at, competitions(name, date_start)')
        .order('created_at', { ascending: false })
        .limit(200);
      if (error) throw error;
      const medalMap: Record<number, string> = { 1: '🥇 1er', 2: '🥈 2e', 3: '🥉 3e' };
      return (data ?? []).map((r) => {
        const comp = (Array.isArray(r.competitions) ? r.competitions[0] : r.competitions) as { name?: string; date_start?: string } | null;
        const rank = r.final_rank as number | null;
        return {
          'Rang': rank == null ? '' : medalMap[rank] ?? `${rank}e`,
          'Athlète': r.athlete_name ?? '',
          'Club': r.athlete_club ?? '',
          'Catégorie': r.category_name ?? '',
          'Discipline': r.event_type ?? '',
          'Score': r.total_score ?? '',
          'Compétition': comp?.name ?? '',
          'Date': comp?.date_start ?? '',
        };
      });
    }
    if (tab === 'rankings') {
      const { data, error } = await supabase
        .from('historical_leaderboard')
        .select('rank_position, athlete_name, club_name, ligue:ligue_name, belt_level, discipline:competition_type, category_name, total_points, gold_medals, silver_medals, bronze_medals, competitions_count:total_competitions, win_rate, athletes(license_no)')
        .order('rank_position')
        .limit(200);
      if (error) throw error;
      return (data ?? []).map((r) => ({
        'Rang': r.rank_position ?? '',
        'Athlète': r.athlete_name ?? '',
        'Licence': (r.athletes as { license_no?: string } | null)?.license_no ?? '',
        'Club': r.club_name ?? '',
        'Ligue': r.ligue ?? '',
        'Ceinture': r.belt_level ?? '',
        'Discipline': r.discipline ?? '',
        'Catégorie': r.category_name ?? '',
        'Points': r.total_points ?? 0,
        'Or': r.gold_medals ?? 0,
        'Argent': r.silver_medals ?? 0,
        'Bronze': r.bronze_medals ?? 0,
        'Compétitions': r.competitions_count ?? 0,
        'Taux victoire (%)': r.win_rate ?? 0,
      }));
    }
    const { data, error } = await supabase
      .from('athlete_performance_metrics')
      .select('athlete_id, discipline, wins, losses, win_rate, created_at, athletes(name, license_no, club, coach, belt)')
      .order('created_at', { ascending: false })
      .limit(200);
    if (error) throw error;
    return (data ?? []).map((r) => {
      const a = (Array.isArray(r.athletes) ? r.athletes[0] : r.athletes) as { name?: string; license_no?: string; club?: string; coach?: string; belt?: string } | null;
      return {
        'Athlète': a?.name ?? '',
        'Licence': a?.license_no ?? '',
        'Club': a?.club ?? '',
        'Coach': a?.coach ?? '',
        'Discipline': r.discipline ?? '',
        'Victoires': r.wins ?? 0,
        'Défaites': r.losses ?? 0,
        'Taux victoire (%)': r.win_rate ?? 0,
        'Ceinture actuelle': a?.belt ?? '',
      };
    });
  }, []);

  /** Rows per tab; null = not loaded yet or failed to load. */
  const [tabData, setTabData] = useState<Record<ActiveTab, Record<string, unknown>[] | null>>({ results: null, rankings: null, metrics: null });
  const [tabErrors, setTabErrors] = useState<Partial<Record<ActiveTab, boolean>>>({});

  useEffect(() => {
    let cancelled = false;
    const all: ActiveTab[] = ['results', 'rankings', 'metrics'];
    Promise.all(all.map((t) => fetchRows(t).then((rows) => ({ t, rows, failed: false }), () => ({ t, rows: null, failed: true }))))
      .then((res) => {
        if (cancelled) return;
        setTabData(Object.fromEntries(res.map((r) => [r.t, r.rows])) as Record<ActiveTab, Record<string, unknown>[] | null>);
        setTabErrors(Object.fromEntries(res.map((r) => [r.t, r.failed])));
      });
    return () => { cancelled = true; };
  }, [fetchRows]);

  // ── Export (shared by all tabs) ────────────────────────────────────────────

  const EXPORT_META: Record<ActiveTab, { file: string; title: string; label: string }> = {
    results: { file: 'resultats-competitions', title: 'Résultats des Compétitions', label: 'Résultats' },
    rankings: { file: 'classement-athletes', title: 'Classement des Athlètes', label: 'Classements' },
    metrics: { file: 'metriques-performance', title: 'Métriques de Performance des Athlètes', label: 'Métriques' },
  };

  const handleExport = useCallback(async (tab: ActiveTab, format: ExportFormat) => {
    const key = `${tab}-${format}`;
    const meta = EXPORT_META[tab];
    setStatus(key, 'loading');
    try {
      const rows = await fetchRows(tab);
      const filtered = filterRows(rows);
      if (filtered.length === 0) {
        setStatus(key, 'idle');
        showToast(
          rows.length === 0
            ? `Aucune donnée à exporter — ${meta.label}. Aucun fichier généré.`
            : `Aucune ligne ne correspond aux filtres — ${meta.label}. Aucun fichier généré.`,
          'warning',
        );
        return;
      }
      const headers = Object.keys(filtered[0]);
      const subtitle = `Saison ${filters.season}${filters.discipline ? ` — ${filters.discipline}` : ''}${filters.club ? ` — ${filters.club}` : ''}`;
      if (format === 'csv') {
        downloadCSV(`${meta.file}-${filters.season}.csv`, rowsToCSV(headers, filtered));
        showToast(`Export CSV — ${meta.label} généré (${filtered.length} lignes)`, 'success');
      } else {
        if (!downloadPDF(meta.title, subtitle, headers, filtered)) {
          setStatus(key, 'idle');
          showToast(PRINT_BLOCKED_MESSAGE, 'error');
          return;
        }
        showToast(`Export PDF — ${meta.label} ouvert pour impression`, 'success');
      }
      setStatus(key, 'done');
    } catch {
      setStatus(key, 'error');
      showToast(`Erreur lors de l'export (${meta.label}) : données indisponibles`, 'error');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchRows, filters, filterRows, setStatus, showToast]);

  const handleResultsExport = (format: ExportFormat) => handleExport('results', format);
  const handleRankingsExport = (format: ExportFormat) => handleExport('rankings', format);
  const handleMetricsExport = (format: ExportFormat) => handleExport('metrics', format);

  // ── KPI Summary (real counts only) ─────────────────────────────────────────

  const fmtCount = (rows: Record<string, unknown>[] | null) => (rows == null ? '—' : String(rows.length));
  const distinct = (rows: Record<string, unknown>[] | null, col: string) =>
    rows == null ? '—' : String(new Set(rows.map((r) => r[col]).filter((v) => v !== '' && v != null)).size);
  const kpis = [
    { label: 'Résultats disponibles', value: fmtCount(tabData.results), sub: tabData.results ? `${distinct(tabData.results, 'Compétition')} compétition(s)` : 'données indisponibles', icon: Trophy, color: 'text-amber-500', bg: 'bg-amber-50', border: 'border-amber-100' },
    { label: 'Athlètes classés', value: fmtCount(tabData.rankings), sub: tabData.rankings ? `${distinct(tabData.rankings, 'Discipline')} discipline(s)` : 'données indisponibles', icon: Medal, color: 'text-primary-500', bg: 'bg-primary-50', border: 'border-primary-100' },
    { label: 'Métriques de performance', value: fmtCount(tabData.metrics), sub: tabData.metrics ? `${distinct(tabData.metrics, 'Coach')} coach(es)` : 'données indisponibles', icon: BarChart2, color: 'text-blue-500', bg: 'bg-blue-50', border: 'border-blue-100' },
    { label: 'Formats d\'export', value: '2', sub: 'CSV · PDF impression', icon: Download, color: 'text-secondary-600', bg: 'bg-secondary-50', border: 'border-secondary-100' },
  ];

  const tabs: { id: ActiveTab; label: string; icon: React.ReactNode; accent: string; accentBg: string }[] = [
    { id: 'results', label: 'Résultats Compétitions', icon: <Trophy size={15} />, accent: 'text-amber-600', accentBg: 'bg-amber-500' },
    { id: 'rankings', label: 'Classements Athlètes', icon: <Medal size={15} />, accent: 'text-primary-600', accentBg: 'bg-primary-500' },
    { id: 'metrics', label: 'Métriques Performance', icon: <BarChart2 size={15} />, accent: 'text-blue-600', accentBg: 'bg-blue-500' },
  ];

  const activeLoaded = tabData[activeTab];
  const activeFailed = !!tabErrors[activeTab];
  const filteredData = filterRows(activeLoaded ?? []);
  const medalCount = String(filteredData.filter((r) => /^(🥇|🥈|🥉)/.test(String(r['Rang'] ?? ''))).length);
  const fd = activeLoaded == null ? null : filteredData;

  return (
    <div className="min-h-screen bg-navy-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">

        {/* ── Page Header ── */}
        <div className="mb-8">
          <div className="flex items-start justify-between flex-wrap gap-4">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <div className="w-8 h-8 rounded-lg bg-primary-500 flex items-center justify-center">
                  <Download size={16} className="text-white" />
                </div>
                <span className="text-xs font-700 text-primary-600 uppercase tracking-widest">Administration</span>
              </div>
              <h1 className="text-2xl font-800 text-navy-900">Centre d'Export Admin</h1>
              <p className="text-sm text-navy-500 mt-1">Exportez les résultats, classements et métriques pour les dossiers fédéraux et la revue des coaches.</p>
            </div>
            <button
              onClick={() => setShowFilters(!showFilters)}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl border text-sm font-600 transition-all ${showFilters ? 'bg-primary-50 border-primary-200 text-primary-700' : 'bg-white border-navy-200 text-navy-700 hover:border-navy-300'}`}
            >
              <Filter size={15} />
              Filtres
              <ChevronDown size={14} className={`transition-transform ${showFilters ? 'rotate-180' : ''}`} />
            </button>
          </div>
        </div>

        {/* ── Filters Panel ── */}
        {showFilters && (
          <div className="bg-white rounded-2xl border border-navy-100 p-5 mb-6 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-700 text-navy-800 flex items-center gap-2"><Filter size={14} /> Filtres d'export</h3>
              <button onClick={() => setFilters({ season: String(currentSeasonYear), discipline: '', category: '', dateFrom: '', dateTo: '', club: '' })} className="text-xs text-navy-400 hover:text-primary-600 transition-colors">Réinitialiser</button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              <div>
                <label className="block text-xs font-600 text-navy-500 mb-1">Saison</label>
                <select value={filters.season} onChange={(e) => setFilters((p) => ({ ...p, season: e.target.value }))} className="w-full px-3 py-2 rounded-lg border border-navy-200 text-xs text-navy-700 bg-white focus:outline-none focus:border-primary-400">
                  {seasonOptions.map((year) => <option key={year} value={year}>{getAnnualSeasonLabel(year)}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-500 mb-1">Discipline</label>
                <select value={filters.discipline} onChange={(e) => setFilters((p) => ({ ...p, discipline: e.target.value }))} className="w-full px-3 py-2 rounded-lg border border-navy-200 text-xs text-navy-700 bg-white focus:outline-none focus:border-primary-400">
                  <option value="">Toutes</option>
                  <option>Kyorugi</option>
                  <option>Poomsae</option>
                  <option>Casse</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-500 mb-1">Catégorie</label>
                <select value={filters.category} onChange={(e) => setFilters((p) => ({ ...p, category: e.target.value }))} className="w-full px-3 py-2 rounded-lg border border-navy-200 text-xs text-navy-700 bg-white focus:outline-none focus:border-primary-400">
                  <option value="">Toutes</option>
                  <option>U15</option>
                  <option>U18</option>
                  <option>U21</option>
                  <option>Senior</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-500 mb-1">Club</label>
                <input type="text" placeholder="Filtrer par club…" value={filters.club} onChange={(e) => setFilters((p) => ({ ...p, club: e.target.value }))} className="w-full px-3 py-2 rounded-lg border border-navy-200 text-xs text-navy-700 bg-white focus:outline-none focus:border-primary-400 placeholder-navy-300" />
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-500 mb-1">Date début</label>
                <input type="date" value={filters.dateFrom} onChange={(e) => setFilters((p) => ({ ...p, dateFrom: e.target.value }))} className="w-full px-3 py-2 rounded-lg border border-navy-200 text-xs text-navy-700 bg-white focus:outline-none focus:border-primary-400" />
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-500 mb-1">Date fin</label>
                <input type="date" value={filters.dateTo} onChange={(e) => setFilters((p) => ({ ...p, dateTo: e.target.value }))} className="w-full px-3 py-2 rounded-lg border border-navy-200 text-xs text-navy-700 bg-white focus:outline-none focus:border-primary-400" />
              </div>
            </div>
          </div>
        )}

        {/* ── KPI Row ── */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          {kpis.map((k) => (
            <div key={k.label} className={`bg-white rounded-2xl border ${k.border} p-4 flex items-center gap-3`}>
              <div className={`w-10 h-10 rounded-xl ${k.bg} flex items-center justify-center shrink-0`}>
                <k.icon size={18} className={k.color} />
              </div>
              <div className="min-w-0">
                <p className="text-xl font-800 text-navy-900">{k.value}</p>
                <p className="text-xs font-600 text-navy-700 truncate">{k.label}</p>
                <p className="text-[10px] text-navy-400 truncate">{k.sub}</p>
              </div>
            </div>
          ))}
        </div>

        {/* ── Tab Navigation ── */}
        <div className="flex gap-1 bg-white rounded-2xl border border-navy-100 p-1.5 mb-6 overflow-x-auto">
          {tabs.map((t) => (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-600 transition-all whitespace-nowrap flex-1 justify-center ${activeTab === t.id ? 'bg-navy-900 text-white shadow-sm' : 'text-navy-500 hover:text-navy-700 hover:bg-navy-50'}`}
            >
              {t.icon}
              {t.label}
            </button>
          ))}
        </div>

        {/* ── Export Cards ── */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8">

          {/* Results Card */}
          {activeTab === 'results' && (
            <div className="lg:col-span-3 grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* CSV Export */}
              <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
                <div className="h-1 bg-secondary-600" />
                <div className="p-6">
                  <div className="flex items-start justify-between mb-4">
                    <div className="flex items-center gap-3">
                      <div className="w-11 h-11 rounded-xl bg-secondary-50 flex items-center justify-center">
                        <FileSpreadsheet size={20} className="text-secondary-600" />
                      </div>
                      <div>
                        <h3 className="font-700 text-navy-800">Export CSV</h3>
                        <span className="text-xs text-secondary-600 font-600 bg-secondary-50 px-2 py-0.5 rounded-full">Tableur / Excel</span>
                      </div>
                    </div>
                    <StatusIcon status={statuses['results-csv'] ?? 'idle'} />
                  </div>
                  <p className="text-sm text-navy-500 mb-5 leading-relaxed">Exportez tous les résultats de compétitions au format CSV pour traitement dans Excel, Google Sheets ou tout logiciel fédéral.</p>
                  <div className="grid grid-cols-3 gap-2 mb-5">
                    {[{ label: 'Résultats', value: fmtCount(fd) }, { label: 'Compétitions', value: distinct(fd, 'Compétition') }, { label: 'Saison', value: filters.season }].map((s) => (
                      <div key={s.label} className="bg-navy-50 rounded-xl p-3 text-center">
                        <p className="text-base font-800 text-navy-800 truncate">{s.value}</p>
                        <p className="text-[10px] text-navy-400 mt-0.5">{s.label}</p>
                      </div>
                    ))}
                  </div>
                  <ExportBtn label="Télécharger CSV" icon={<Download size={14} />} onClick={() => handleResultsExport('csv')} disabled={statuses['results-csv'] === 'loading'} variant="csv" />
                </div>
              </div>

              {/* PDF Export */}
              <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
                <div className="h-1 bg-navy-800" />
                <div className="p-6">
                  <div className="flex items-start justify-between mb-4">
                    <div className="flex items-center gap-3">
                      <div className="w-11 h-11 rounded-xl bg-navy-50 flex items-center justify-center">
                        <FileText size={20} className="text-navy-700" />
                      </div>
                      <div>
                        <h3 className="font-700 text-navy-800">Export PDF</h3>
                        <span className="text-xs text-navy-600 font-600 bg-navy-100 px-2 py-0.5 rounded-full">Impression officielle</span>
                      </div>
                    </div>
                    <StatusIcon status={statuses['results-pdf'] ?? 'idle'} />
                  </div>
                  <p className="text-sm text-navy-500 mb-5 leading-relaxed">Générez un rapport PDF officiel des résultats, formaté pour les archives fédérales et la distribution aux coaches et officiels.</p>
                  <div className="grid grid-cols-3 gap-2 mb-5">
                    {[{ label: 'Médailles', value: fd == null ? '—' : medalCount }, { label: 'Disciplines', value: distinct(fd, 'Discipline') }, { label: 'Format', value: 'A4' }].map((s) => (
                      <div key={s.label} className="bg-navy-50 rounded-xl p-3 text-center">
                        <p className="text-base font-800 text-navy-800">{s.value}</p>
                        <p className="text-[10px] text-navy-400 mt-0.5">{s.label}</p>
                      </div>
                    ))}
                  </div>
                  <ExportBtn label="Générer PDF" icon={<FileText size={14} />} onClick={() => handleResultsExport('pdf')} disabled={statuses['results-pdf'] === 'loading'} variant="pdf" />
                </div>
              </div>
            </div>
          )}

          {/* Rankings Card */}
          {activeTab === 'rankings' && (
            <div className="lg:col-span-3 grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
                <div className="h-1 bg-secondary-600" />
                <div className="p-6">
                  <div className="flex items-start justify-between mb-4">
                    <div className="flex items-center gap-3">
                      <div className="w-11 h-11 rounded-xl bg-secondary-50 flex items-center justify-center">
                        <FileSpreadsheet size={20} className="text-secondary-600" />
                      </div>
                      <div>
                        <h3 className="font-700 text-navy-800">Classements CSV</h3>
                        <span className="text-xs text-secondary-600 font-600 bg-secondary-50 px-2 py-0.5 rounded-full">Tableur / Excel</span>
                      </div>
                    </div>
                    <StatusIcon status={statuses['rankings-csv'] ?? 'idle'} />
                  </div>
                  <p className="text-sm text-navy-500 mb-5 leading-relaxed">Exportez le classement complet des athlètes avec points, médailles et taux de victoire pour analyse par les coaches et la fédération.</p>
                  <div className="grid grid-cols-3 gap-2 mb-5">
                    {[{ label: 'Athlètes', value: fmtCount(fd) }, { label: 'Disciplines', value: distinct(fd, 'Discipline') }, { label: 'Saison', value: filters.season }].map((s) => (
                      <div key={s.label} className="bg-navy-50 rounded-xl p-3 text-center">
                        <p className="text-base font-800 text-navy-800 truncate">{s.value}</p>
                        <p className="text-[10px] text-navy-400 mt-0.5">{s.label}</p>
                      </div>
                    ))}
                  </div>
                  <ExportBtn label="Télécharger CSV" icon={<Download size={14} />} onClick={() => handleRankingsExport('csv')} disabled={statuses['rankings-csv'] === 'loading'} variant="csv" />
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
                <div className="h-1 bg-navy-800" />
                <div className="p-6">
                  <div className="flex items-start justify-between mb-4">
                    <div className="flex items-center gap-3">
                      <div className="w-11 h-11 rounded-xl bg-navy-50 flex items-center justify-center">
                        <FileText size={20} className="text-navy-700" />
                      </div>
                      <div>
                        <h3 className="font-700 text-navy-800">Classements PDF</h3>
                        <span className="text-xs text-navy-600 font-600 bg-navy-100 px-2 py-0.5 rounded-full">Rapport officiel</span>
                      </div>
                    </div>
                    <StatusIcon status={statuses['rankings-pdf'] ?? 'idle'} />
                  </div>
                  <p className="text-sm text-navy-500 mb-5 leading-relaxed">Rapport PDF du classement national formaté pour les archives fédérales, remise de prix et communication officielle.</p>
                  <div className="grid grid-cols-3 gap-2 mb-5">
                    {[{ label: 'Classés', value: fmtCount(fd) }, { label: 'Clubs', value: distinct(fd, 'Club') }, { label: 'Format', value: 'A4' }].map((s) => (
                      <div key={s.label} className="bg-navy-50 rounded-xl p-3 text-center">
                        <p className="text-base font-800 text-navy-800">{s.value}</p>
                        <p className="text-[10px] text-navy-400 mt-0.5">{s.label}</p>
                      </div>
                    ))}
                  </div>
                  <ExportBtn label="Générer PDF" icon={<FileText size={14} />} onClick={() => handleRankingsExport('pdf')} disabled={statuses['rankings-pdf'] === 'loading'} variant="pdf" />
                </div>
              </div>
            </div>
          )}

          {/* Metrics Card */}
          {activeTab === 'metrics' && (
            <div className="lg:col-span-3 grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
                <div className="h-1 bg-secondary-600" />
                <div className="p-6">
                  <div className="flex items-start justify-between mb-4">
                    <div className="flex items-center gap-3">
                      <div className="w-11 h-11 rounded-xl bg-secondary-50 flex items-center justify-center">
                        <FileSpreadsheet size={20} className="text-secondary-600" />
                      </div>
                      <div>
                        <h3 className="font-700 text-navy-800">Métriques CSV</h3>
                        <span className="text-xs text-secondary-600 font-600 bg-secondary-50 px-2 py-0.5 rounded-full">Analyse coach</span>
                      </div>
                    </div>
                    <StatusIcon status={statuses['metrics-csv'] ?? 'idle'} />
                  </div>
                  <p className="text-sm text-navy-500 mb-5 leading-relaxed">Exportez les métriques détaillées de performance par athlète — victoires, défaites, progression de grade, données coach — pour revue et analyse.</p>
                  <div className="grid grid-cols-3 gap-2 mb-5">
                    {[{ label: 'Athlètes', value: fmtCount(fd) }, { label: 'Indicateurs', value: fd && fd.length > 0 ? String(Object.keys(fd[0]).length) : '—' }, { label: 'Saison', value: filters.season }].map((s) => (
                      <div key={s.label} className="bg-navy-50 rounded-xl p-3 text-center">
                        <p className="text-base font-800 text-navy-800 truncate">{s.value}</p>
                        <p className="text-[10px] text-navy-400 mt-0.5">{s.label}</p>
                      </div>
                    ))}
                  </div>
                  <ExportBtn label="Télécharger CSV" icon={<Download size={14} />} onClick={() => handleMetricsExport('csv')} disabled={statuses['metrics-csv'] === 'loading'} variant="csv" />
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
                <div className="h-1 bg-navy-800" />
                <div className="p-6">
                  <div className="flex items-start justify-between mb-4">
                    <div className="flex items-center gap-3">
                      <div className="w-11 h-11 rounded-xl bg-navy-50 flex items-center justify-center">
                        <FileText size={20} className="text-navy-700" />
                      </div>
                      <div>
                        <h3 className="font-700 text-navy-800">Métriques PDF</h3>
                        <span className="text-xs text-navy-600 font-600 bg-navy-100 px-2 py-0.5 rounded-full">Rapport coach</span>
                      </div>
                    </div>
                    <StatusIcon status={statuses['metrics-pdf'] ?? 'idle'} />
                  </div>
                  <p className="text-sm text-navy-500 mb-5 leading-relaxed">Rapport PDF des métriques de performance pour distribution aux coaches, avec indicateurs de progression et recommandations de suivi.</p>
                  <div className="grid grid-cols-3 gap-2 mb-5">
                    {[{ label: 'Coaches', value: distinct(fd, 'Coach') }, { label: 'Clubs', value: distinct(fd, 'Club') }, { label: 'Format', value: 'A4' }].map((s) => (
                      <div key={s.label} className="bg-navy-50 rounded-xl p-3 text-center">
                        <p className="text-base font-800 text-navy-800">{s.value}</p>
                        <p className="text-[10px] text-navy-400 mt-0.5">{s.label}</p>
                      </div>
                    ))}
                  </div>
                  <ExportBtn label="Générer PDF" icon={<FileText size={14} />} onClick={() => handleMetricsExport('pdf')} disabled={statuses['metrics-pdf'] === 'loading'} variant="pdf" />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* ── Data Preview ── */}
        <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
          <div className="flex items-center justify-between px-6 py-4 border-b border-navy-100">
            <div className="flex items-center gap-2">
              <Eye size={16} className="text-navy-500" />
              <h3 className="font-700 text-navy-800 text-sm">Aperçu des données</h3>
              <span className="text-xs text-navy-400 bg-navy-50 px-2 py-0.5 rounded-full">{filteredData.length} lignes</span>
              {(filters.discipline || filters.club) && (
                <span className="text-xs text-primary-600 bg-primary-50 px-2 py-0.5 rounded-full font-600">Filtré</span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-navy-400">5 premières lignes affichées</span>
            </div>
          </div>
          <div className="p-4">
            {filteredData.length === 0 ? (
              <p className="py-8 text-center text-sm text-navy-400">
                {activeFailed
                  ? 'Impossible de charger ces données. Aucun export ne sera généré tant que la source est indisponible.'
                  : activeLoaded == null
                    ? 'Chargement…'
                    : activeLoaded.length === 0
                      ? 'Aucune donnée disponible.'
                      : 'Aucune ligne ne correspond aux filtres.'}
              </p>
            ) : (
              <PreviewTable rows={filteredData} maxRows={5} />
            )}
          </div>
        </div>

        {/* ── Usage Note ── */}
        <div className="mt-6 bg-primary-50 border border-primary-100 rounded-2xl p-4 flex items-start gap-3">
          <Target size={16} className="text-primary-600 mt-0.5 shrink-0" />
          <div>
            <p className="text-sm font-700 text-primary-800 mb-1">Usage des exports</p>
            <p className="text-xs text-primary-700 leading-relaxed">
              Les exports CSV sont destinés à l'analyse dans Excel/Google Sheets et aux systèmes fédéraux. Les exports PDF sont formatés pour l'impression officielle, les archives fédérales et la distribution aux coaches. Tous les documents sont marqués <strong>TKD365 pro — Fédération — Confidentiel</strong>.
            </p>
          </div>
        </div>

      </main>
    </div>
  );
}
