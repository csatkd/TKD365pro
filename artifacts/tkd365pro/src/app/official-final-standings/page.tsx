'use client';
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { Trophy, Search, RefreshCw, Download, Filter, Award, Users, BarChart2, Loader2, ChevronDown, ChevronUp, Medal, FileText, Star, Globe,  } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useToast, ToastContainer } from '@/components/ui/Toast';

// ─── Types ────────────────────────────────────────────────────────────────────
interface Competition {
  id: string;
  name: string;
  comp_type: string;
  date_start: string;
  date_end: string | null;
  city: string | null;
  status: string;
}

type Discipline = 'Kyorugi' | 'Poomsae' | 'Cassé' | 'all';
type MedalType = 'gold' | 'silver' | 'bronze' | null;

interface StandingRow {
  competition_id: string;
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
  medal: MedalType;
  total_score: number | null;
  ranking_points_awarded: number;
  notes: string | null;
  created_at: string;
}

interface CategoryGroup {
  key: string;
  discipline: string;
  category_name: string;
  weight_category: string | null;
  belt_grade: string | null;
  rows: StandingRow[];
  gold: StandingRow | null;
  silver: StandingRow | null;
  bronze: StandingRow | null;
}

interface ClubSummary {
  club_name: string;
  gold: number;
  silver: number;
  bronze: number;
  total_medals: number;
  total_points: number;
  athletes: number;
  rank: number;
}

// ─── Constants ────────────────────────────────────────────────────────────────
const DISCIPLINE_CONFIG: Record<string, { color: string; bg: string; border: string; icon: string; label?: string }> = {
  Kyorugi: { color: 'text-red-700',    bg: 'bg-red-50',    border: 'border-red-200',    icon: '🥊' },
  Poomsae: { color: 'text-violet-700', bg: 'bg-violet-50', border: 'border-violet-200', icon: '🌀' },
  'Cassé':  { color: 'text-orange-700',bg: 'bg-orange-50', border: 'border-orange-200', icon: '🪵', label: 'Casse' },
};

const MEDAL_CONFIG = {
  gold:   { icon: '🥇', label: 'Or',     bg: 'bg-yellow-50', border: 'border-yellow-300', text: 'text-yellow-700', badge: 'bg-yellow-100 text-yellow-800' },
  silver: { icon: '🥈', label: 'Argent', bg: 'bg-slate-50',  border: 'border-slate-300',  text: 'text-slate-600',  badge: 'bg-slate-100 text-slate-700' },
  bronze: { icon: '🥉', label: 'Bronze', bg: 'bg-orange-50', border: 'border-orange-300', text: 'text-orange-700', badge: 'bg-orange-100 text-orange-800' },
};

// ─── Sub-components ───────────────────────────────────────────────────────────
function RankBadge({ rank }: { rank: number }) {
  if (rank === 1) return <div className="w-8 h-8 rounded-full flex items-center justify-center text-base bg-yellow-50 border-2 border-yellow-300 shrink-0">🥇</div>;
  if (rank === 2) return <div className="w-8 h-8 rounded-full flex items-center justify-center text-base bg-slate-50 border-2 border-slate-300 shrink-0">🥈</div>;
  if (rank === 3) return <div className="w-8 h-8 rounded-full flex items-center justify-center text-base bg-orange-50 border-2 border-orange-300 shrink-0">🥉</div>;
  return <div className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold bg-slate-100 text-slate-600 border border-slate-200 shrink-0">{rank}</div>;
}

function DisciplineBadge({ discipline }: { discipline: string }) {
  const cfg = DISCIPLINE_CONFIG[discipline] ?? { color: 'text-slate-600', bg: 'bg-slate-100', border: 'border-slate-200', icon: '🏅' };
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-xs font-semibold ${cfg.bg} ${cfg.color} ${cfg.border}`}>
      <span>{cfg.icon}</span>
      {cfg.label ?? discipline}
    </span>
  );
}

// ─── PDF Generation ───────────────────────────────────────────────────────────
function generatePDFContent(
  groups: CategoryGroup[],
  competitionName: string,
  competitionDate: string | null,
  competitionCity: string | null,
  filterDiscipline: Discipline,
): string {
  const dateStr = competitionDate ? new Date(competitionDate).toLocaleDateString('fr-FR', { year: 'numeric', month: 'long', day: 'numeric' }) : '';
  const disciplineLabel = filterDiscipline === 'all' ? 'Toutes Disciplines' : filterDiscipline;

  const medalRow = (row: StandingRow | null, medalType: 'gold' | 'silver' | 'bronze') => {
    if (!row) return `<td colspan="4" style="color:#94a3b8;font-style:italic;padding:6px 8px;">—</td>`;
    const icons: Record<string, string> = { gold: '🥇', silver: '🥈', bronze: '🥉' };
    const score = row.total_score != null ? row.total_score.toFixed(2) : '—';
    return `
      <td style="padding:6px 8px;">${icons[medalType]} ${MEDAL_CONFIG[medalType].label}</td>
      <td style="padding:6px 8px;font-weight:600;">${row.athlete_name}</td>
      <td style="padding:6px 8px;color:#64748b;">${row.club_name}</td>
      <td style="padding:6px 8px;text-align:right;font-weight:600;">${score}</td>
    `;
  };

  const categoryRows = groups.map(g => {
    const discCfg = DISCIPLINE_CONFIG[g.discipline] ?? { icon: '🏅' };
    const allRows = g.rows.map(r => {
      const score = r.total_score != null ? r.total_score.toFixed(2) : '—';
      const medalIcon = r.medal ? { gold: '🥇', silver: '🥈', bronze: '🥉' }[r.medal] : '';
      const rowBg = r.medal === 'gold' ? '#fefce8' : r.medal === 'silver' ? '#f8fafc' : r.medal === 'bronze' ? '#fff7ed' : '#ffffff';
      return `
        <tr style="background:${rowBg};border-bottom:1px solid #e2e8f0;">
          <td style="padding:5px 8px;text-align:center;">${r.final_rank}</td>
          <td style="padding:5px 8px;">${medalIcon} ${r.athlete_name}</td>
          <td style="padding:5px 8px;color:#64748b;">${r.club_name}</td>
          <td style="padding:5px 8px;text-align:right;font-weight:600;">${score}</td>
          <td style="padding:5px 8px;text-align:right;color:#6366f1;">${r.ranking_points_awarded} pts</td>
        </tr>
      `;
    }).join('');

    return `
      <div style="margin-bottom:24px;page-break-inside:avoid;">
        <div style="background:#1e293b;color:white;padding:8px 12px;border-radius:6px 6px 0 0;display:flex;align-items:center;gap:8px;">
          <span>${discCfg.icon}</span>
          <span style="font-weight:700;font-size:13px;">${g.category_name}</span>
          <span style="margin-left:auto;font-size:11px;opacity:0.7;">${g.discipline === 'Cassé' ? 'Casse' : g.discipline}</span>
          ${g.weight_category ? `<span style="font-size:11px;opacity:0.7;">· ${g.weight_category}</span>` : ''}
          ${!/kyorugi/i.test(g.discipline) && g.belt_grade ? `<span style="font-size:11px;opacity:0.7;">· ${g.belt_grade}</span>` : ''}
        </div>
        <table style="width:100%;border-collapse:collapse;font-size:12px;">
          <thead>
            <tr style="background:#f1f5f9;">
              <th style="padding:5px 8px;text-align:center;width:40px;">#</th>
              <th style="padding:5px 8px;text-align:left;">Athlète</th>
              <th style="padding:5px 8px;text-align:left;">Club</th>
              <th style="padding:5px 8px;text-align:right;">Score</th>
              <th style="padding:5px 8px;text-align:right;">Points</th>
            </tr>
          </thead>
          <tbody>${allRows}</tbody>
        </table>
      </div>
    `;
  }).join('');

  return `
    <!DOCTYPE html>
    <html lang="fr">
    <head>
      <meta charset="UTF-8"/>
      <title>Classements Officiels — ${competitionName}</title>
      <style>
        * { box-sizing: border-box; margin: 0; padding: 0; }
        body { font-family: 'Segoe UI', Arial, sans-serif; font-size: 12px; color: #1e293b; background: white; }
        @media print {
          body { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
          .no-print { display: none !important; }
        }
      </style>
    </head>
    <body style="padding:24px;">
      <!-- Header -->
      <div style="text-align:center;margin-bottom:24px;border-bottom:3px solid #1e293b;padding-bottom:16px;">
        <div style="font-size:10px;text-transform:uppercase;letter-spacing:2px;color:#64748b;margin-bottom:4px;">Fédération Taekwondo</div>
        <h1 style="font-size:22px;font-weight:800;color:#1e293b;">Classements Officiels Finaux</h1>
        <h2 style="font-size:16px;font-weight:600;color:#475569;margin-top:4px;">${competitionName}</h2>
        <div style="display:flex;justify-content:center;gap:24px;margin-top:8px;font-size:11px;color:#64748b;">
          ${dateStr ? `<span>📅 ${dateStr}</span>` : ''}
          ${competitionCity ? `<span>📍 ${competitionCity}</span>` : ''}
          <span>🏅 ${disciplineLabel}</span>
          <span>📊 ${groups.length} catégorie(s)</span>
        </div>
      </div>

      <!-- Medal Podium Summary -->
      <div style="margin-bottom:24px;">
        <h3 style="font-size:13px;font-weight:700;margin-bottom:10px;color:#1e293b;">🏆 Podium par Catégorie</h3>
        <table style="width:100%;border-collapse:collapse;font-size:11px;">
          <thead>
            <tr style="background:#1e293b;color:white;">
              <th style="padding:6px 8px;text-align:left;">Catégorie</th>
              <th style="padding:6px 8px;text-align:left;">Médaille</th>
              <th style="padding:6px 8px;text-align:left;">Athlète</th>
              <th style="padding:6px 8px;text-align:left;">Club</th>
              <th style="padding:6px 8px;text-align:right;">Score</th>
            </tr>
          </thead>
          <tbody>
            ${groups.map(g => `
              <tr style="background:#fefce8;border-bottom:1px solid #e2e8f0;">${medalRow(g.gold, 'gold')}</tr>
              <tr style="background:#f8fafc;border-bottom:1px solid #e2e8f0;">${medalRow(g.silver, 'silver')}</tr>
              <tr style="background:#fff7ed;border-bottom:2px solid #cbd5e1;">${medalRow(g.bronze, 'bronze')}</tr>
            `).join('')}
          </tbody>
        </table>
      </div>

      <!-- Full Rankings by Category -->
      <h3 style="font-size:13px;font-weight:700;margin-bottom:12px;color:#1e293b;">📋 Classements Complets par Catégorie</h3>
      ${categoryRows}

      <!-- Footer -->
      <div style="margin-top:32px;padding-top:12px;border-top:1px solid #e2e8f0;display:grid;grid-template-columns:1fr auto 1fr;align-items:center;font-size:10px;color:#94a3b8;">
        <span>Généré le ${new Date().toLocaleDateString('fr-FR', { year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>
        <span style="text-align:center;">TKD365 pro — Classements Officiels</span>
        <span style="text-align:right;">Document officiel — Ne pas modifier</span>
      </div>
    </body>
    </html>
  `;
}

// ─── Main Component ───────────────────────────────────────────────────────────
export default function OfficialFinalStandingsPage() {
  const supabase = createClient();
  const { toasts, addToast, removeToast } = useToast();
  const mountedRef = useRef(true);

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedComp, setSelectedComp] = useState('');
  const [activeComp, setActiveComp] = useState<Competition | null>(null);
  const [standings, setStandings] = useState<StandingRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterDiscipline, setFilterDiscipline] = useState<Discipline>('all');
  const [filterMedal, setFilterMedal] = useState<'all' | 'medalists'>('all');
  const [activeTab, setActiveTab] = useState<'standings' | 'clubs' | 'podium'>('standings');
  const [expandedCategories, setExpandedCategories] = useState<Set<string>>(new Set());
  const [exportingPDF, setExportingPDF] = useState(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  // Fetch all competitions (all types)
  useEffect(() => {
    const fetchComps = async () => {
      const { data } = await supabase
        .from('competitions')
        .select('id, name, comp_type, date_start, date_end, city, status')
        .order('date_start', { ascending: false });
      if (data && mountedRef.current) {
        setCompetitions(data);
        const active = data.find(c => c.status === 'active' || c.status === 'en_cours') ?? data[0];
        if (active) { setSelectedComp(active.id); setActiveComp(active); }
      }
    };
    fetchComps();
  }, []);

  // Fetch standings from all three disciplines for selected competition
  const fetchStandings = useCallback(async (compId: string) => {
    if (!compId) return;
    setLoading(true);
    try {
      const [kyoRes, pooRes, casRes] = await Promise.all([
        supabase.from('kyorugi_final_results').select('*').eq('competition_id', compId).order('category_name').order('final_rank'),
        supabase.from('poomsae_final_results').select('*').eq('competition_id', compId).order('category_name').order('final_rank'),
        supabase.from('casse_final_results').select('*').eq('competition_id', compId).order('category_name').order('final_rank'),
      ]);

      const comp = competitions.find(c => c.id === compId);
      const compName = comp?.name ?? '';
      const compDate = comp?.date_start ?? null;
      const compCity = comp?.city ?? null;

      const rows: StandingRow[] = [];

      if (kyoRes.data) {
        for (const r of kyoRes.data) {
          rows.push({
            competition_id: r.competition_id,
            competition_name: compName,
            competition_date: compDate,
            competition_city: compCity,
            discipline: 'Kyorugi',
            category_name: r.category_name,
            weight_category: null,
            belt_grade: null,
            athlete_name: r.athlete_name,
            club_name: r.athlete_club ?? '',
            final_rank: r.final_rank,
            medal: r.medal,
            total_score: r.total_score,
            ranking_points_awarded: r.ranking_points_awarded ?? 0,
            notes: r.notes,
            created_at: r.created_at,
          });
        }
      }
      if (pooRes.data) {
        for (const r of pooRes.data) {
          rows.push({
            competition_id: r.competition_id,
            competition_name: compName,
            competition_date: compDate,
            competition_city: compCity,
            discipline: 'Poomsae',
            category_name: r.category_name,
            weight_category: null,
            belt_grade: r.belt_grade ?? null,
            athlete_name: r.athlete_name,
            club_name: r.athlete_club ?? '',
            final_rank: r.final_rank,
            medal: r.medal,
            total_score: r.total_score,
            ranking_points_awarded: r.ranking_points_awarded ?? 0,
            notes: r.notes,
            created_at: r.created_at,
          });
        }
      }
      if (casRes.data) {
        for (const r of casRes.data) {
          rows.push({
            competition_id: r.competition_id,
            competition_name: compName,
            competition_date: compDate,
            competition_city: compCity,
            discipline: 'Cassé',
            category_name: r.category_name,
            weight_category: r.weight_category ?? null,
            belt_grade: null,
            athlete_name: r.athlete_name,
            club_name: r.athlete_club ?? '',
            final_rank: r.final_rank,
            medal: r.medal,
            total_score: r.total_score,
            ranking_points_awarded: r.ranking_points_awarded ?? 0,
            notes: r.notes,
            created_at: r.created_at,
          });
        }
      }

      if (mountedRef.current) setStandings(rows);
    } catch {
      addToast('Erreur lors du chargement des classements', 'error');
    }
    setLoading(false);
  }, [competitions]);

  useEffect(() => {
    if (selectedComp) {
      setActiveComp(competitions.find(c => c.id === selectedComp) ?? null);
      fetchStandings(selectedComp);
    }
  }, [selectedComp, competitions]);

  // Build category groups
  const categoryGroups = useMemo((): CategoryGroup[] => {
    let filtered = standings;
    if (filterDiscipline !== 'all') filtered = filtered.filter(r => r.discipline === filterDiscipline);
    if (filterMedal === 'medalists') filtered = filtered.filter(r => r.medal != null);
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      filtered = filtered.filter(r =>
        r.athlete_name.toLowerCase().includes(q) ||
        r.club_name.toLowerCase().includes(q) ||
        r.category_name.toLowerCase().includes(q) ||
        r.discipline.toLowerCase().includes(q)
      );
    }

    const map: Record<string, CategoryGroup> = {};
    for (const row of filtered) {
      const key = `${row.discipline}__${row.category_name}`;
      if (!map[key]) {
        map[key] = {
          key,
          discipline: row.discipline,
          category_name: row.category_name,
          weight_category: row.weight_category,
          belt_grade: row.belt_grade,
          rows: [],
          gold: null,
          silver: null,
          bronze: null,
        };
      }
      map[key].rows.push(row);
      if (row.medal === 'gold') map[key].gold = row;
      if (row.medal === 'silver') map[key].silver = row;
      if (row.medal === 'bronze') map[key].bronze = row;
    }

    return Object.values(map).sort((a, b) => {
      if (a.discipline !== b.discipline) return a.discipline.localeCompare(b.discipline);
      return a.category_name.localeCompare(b.category_name);
    });
  }, [standings, filterDiscipline, filterMedal, searchQuery]);

  // Club medal table
  const clubSummary = useMemo((): ClubSummary[] => {
    const map: Record<string, ClubSummary> = {};
    for (const row of standings) {
      if (!map[row.club_name]) map[row.club_name] = { club_name: row.club_name, gold: 0, silver: 0, bronze: 0, total_medals: 0, total_points: 0, athletes: 0, rank: 0 };
      map[row.club_name].athletes++;
      map[row.club_name].total_points += row.ranking_points_awarded;
      if (row.medal === 'gold') { map[row.club_name].gold++; map[row.club_name].total_medals++; }
      else if (row.medal === 'silver') { map[row.club_name].silver++; map[row.club_name].total_medals++; }
      else if (row.medal === 'bronze') { map[row.club_name].bronze++; map[row.club_name].total_medals++; }
    }
    return Object.values(map)
      .sort((a, b) => b.gold !== a.gold ? b.gold - a.gold : b.silver !== a.silver ? b.silver - a.silver : b.bronze - a.bronze)
      .map((c, i) => ({ ...c, rank: i + 1 }));
  }, [standings]);

  // KPIs
  const kpis = useMemo(() => {
    const medalists = standings.filter(r => r.medal != null);
    const gold = standings.filter(r => r.medal === 'gold').length;
    const silver = standings.filter(r => r.medal === 'silver').length;
    const bronze = standings.filter(r => r.medal === 'bronze').length;
    const disciplines = new Set(standings.map(r => r.discipline)).size;
    const categories = new Set(standings.map(r => `${r.discipline}__${r.category_name}`)).size;
    return { total: standings.length, medalists: medalists.length, gold, silver, bronze, disciplines, categories };
  }, [standings]);

  const toggleCategory = (key: string) => {
    setExpandedCategories(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const expandAll = () => setExpandedCategories(new Set(categoryGroups.map(g => g.key)));
  const collapseAll = () => setExpandedCategories(new Set());

  // PDF Export
  const handleExportPDF = useCallback(async () => {
    if (!activeComp || categoryGroups.length === 0) {
      addToast('Aucune donnée à exporter', 'error');
      return;
    }
    setExportingPDF(true);
    try {
      const html = generatePDFContent(categoryGroups, activeComp.name, activeComp.date_start, activeComp.city, filterDiscipline);
      const printWindow = window.open('', '_blank');
      if (!printWindow) {
        addToast('Veuillez autoriser les popups pour exporter en PDF', 'error');
        setExportingPDF(false);
        return;
      }
      printWindow.document.write(html);
      printWindow.document.close();
      printWindow.focus();
      setTimeout(() => {
        printWindow.print();
        setExportingPDF(false);
      }, 800);
    } catch {
      addToast('Erreur lors de la génération du PDF', 'error');
      setExportingPDF(false);
    }
  }, [activeComp, categoryGroups, filterDiscipline]);

  // CSV Export
  const handleExportCSV = useCallback(() => {
    if (standings.length === 0) { addToast('Aucune donnée à exporter', 'error'); return; }
    const kyorugiOnly = standings.length > 0 && standings.every((row) => /kyorugi/i.test(row.discipline));
    const headers = ['Discipline', 'Catégorie', 'Poids', ...(!kyorugiOnly ? ['Ceinture'] : []), 'Rang', 'Médaille', 'Athlète', 'Club', 'Score', 'Points'];
    const rows = standings.map(r => [
      r.discipline, r.category_name, r.weight_category ?? '',
      ...(!kyorugiOnly ? [/kyorugi/i.test(r.discipline) ? '' : r.belt_grade ?? ''] : []),
      r.final_rank, r.medal ?? '', r.athlete_name, r.club_name,
      r.total_score ?? '', r.ranking_points_awarded,
    ]);
    const csv = [headers, ...rows].map(row => row.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `classements_officiels_${activeComp?.name?.replace(/\s+/g, '_') ?? 'competition'}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    addToast('Export CSV téléchargé', 'success');
  }, [standings, activeComp]);

  const disciplineOptions: { value: Discipline; label: string; icon: string }[] = [
    { value: 'all', label: 'Toutes disciplines', icon: '🏅' },
    { value: 'Kyorugi', label: 'Kyorugi', icon: '🥊' },
    { value: 'Poomsae', label: 'Poomsae', icon: '🌀' },
    { value: 'Cassé', label: 'Casse', icon: '🪵' },
  ];

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 py-6 space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Trophy className="w-6 h-6 text-yellow-500" />
              <h1 className="text-2xl font-bold text-slate-800">Classements Officiels Finaux</h1>
            </div>
            <p className="text-sm text-slate-500">Agrégation des scores juges par discipline, poids et ceinture — Médaillés mis en évidence</p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={() => fetchStandings(selectedComp)}
              disabled={loading || !selectedComp}
              className="flex items-center gap-1.5 px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              Actualiser
            </button>
            <button
              onClick={handleExportCSV}
              disabled={standings.length === 0}
              className="flex items-center gap-1.5 px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors"
            >
              <Download className="w-4 h-4 text-emerald-600" />
              CSV
            </button>
            <button
              onClick={handleExportPDF}
              disabled={exportingPDF || categoryGroups.length === 0}
              className="flex items-center gap-1.5 px-3 py-2 text-sm bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-50 transition-colors"
            >
              {exportingPDF ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4" />}
              Fiche PDF
            </button>
          </div>
        </div>

        {/* Competition Selector */}
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="flex flex-col sm:flex-row gap-4">
            <div className="flex-1">
              <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Compétition</label>
              <select
                value={selectedComp}
                onChange={e => setSelectedComp(e.target.value)}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300"
              >
                <option value="">— Sélectionner une compétition —</option>
                {competitions.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.name} {c.date_start ? `(${new Date(c.date_start).toLocaleDateString('fr-FR')})` : ''} — {c.comp_type}
                  </option>
                ))}
              </select>
            </div>
            {activeComp && (
              <div className="flex items-end gap-3 text-sm text-slate-500">
                {activeComp.city && <span className="flex items-center gap-1"><Globe className="w-3.5 h-3.5" />{activeComp.city}</span>}
                <span className={`px-2 py-1 rounded-full text-xs font-semibold ${activeComp.status === 'active' || activeComp.status === 'en_cours' ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
                  {activeComp.status === 'active' || activeComp.status === 'en_cours' ? '🟢 En cours' : activeComp.status}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* KPI Bar */}
        {standings.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
            {[
              { label: 'Résultats', value: kpis.total, icon: <BarChart2 className="w-4 h-4 text-indigo-500" />, bg: 'bg-indigo-50' },
              { label: 'Disciplines', value: kpis.disciplines, icon: <Star className="w-4 h-4 text-violet-500" />, bg: 'bg-violet-50' },
              { label: 'Catégories', value: kpis.categories, icon: <Filter className="w-4 h-4 text-blue-500" />, bg: 'bg-blue-50' },
              { label: 'Médaillés', value: kpis.medalists, icon: <Award className="w-4 h-4 text-yellow-500" />, bg: 'bg-yellow-50' },
              { label: '🥇 Or', value: kpis.gold, icon: null, bg: 'bg-yellow-50' },
              { label: '🥈 Argent', value: kpis.silver, icon: null, bg: 'bg-slate-50' },
              { label: '🥉 Bronze', value: kpis.bronze, icon: null, bg: 'bg-orange-50' },
            ].map((kpi, i) => (
              <div key={i} className={`${kpi.bg} rounded-xl border border-slate-200 p-3 text-center`}>
                {kpi.icon && <div className="flex justify-center mb-1">{kpi.icon}</div>}
                <div className="text-xl font-bold text-slate-800">{kpi.value}</div>
                <div className="text-xs text-slate-500 mt-0.5">{kpi.label}</div>
              </div>
            ))}
          </div>
        )}

        {/* Filters */}
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                type="text"
                placeholder="Rechercher athlète, club, catégorie..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300"
              />
            </div>
            <div className="flex gap-2 flex-wrap">
              {disciplineOptions.map(opt => (
                <button
                  key={opt.value}
                  onClick={() => setFilterDiscipline(opt.value)}
                  className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium border transition-colors ${
                    filterDiscipline === opt.value
                      ? 'bg-indigo-600 text-white border-indigo-600' :'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <span>{opt.icon}</span>
                  {opt.label}
                </button>
              ))}
              <button
                onClick={() => setFilterMedal(prev => prev === 'all' ? 'medalists' : 'all')}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium border transition-colors ${
                  filterMedal === 'medalists' ?'bg-yellow-500 text-white border-yellow-500' :'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <Medal className="w-4 h-4" />
                Médaillés
              </button>
            </div>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 bg-white rounded-xl border border-slate-200 p-1">
          {[
            { key: 'standings', label: 'Classements', icon: <Trophy className="w-4 h-4" /> },
            { key: 'podium', label: 'Podium', icon: <Award className="w-4 h-4" /> },
            { key: 'clubs', label: 'Palmarès Clubs', icon: <Users className="w-4 h-4" /> },
          ].map(tab => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key as typeof activeTab)}
              className={`flex-1 flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                activeTab === tab.key ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              {tab.icon}
              {tab.label}
            </button>
          ))}
        </div>

        {/* Loading */}
        {loading && (
          <div className="flex items-center justify-center py-16">
            <Loader2 className="w-8 h-8 animate-spin text-indigo-500" />
            <span className="ml-3 text-slate-500">Chargement des classements...</span>
          </div>
        )}

        {/* Empty state */}
        {!loading && selectedComp && standings.length === 0 && (
          <div className="text-center py-16 bg-white rounded-xl border border-slate-200">
            <Trophy className="w-12 h-12 text-slate-300 mx-auto mb-3" />
            <p className="text-slate-500 font-medium">Aucun résultat final disponible</p>
            <p className="text-sm text-slate-400 mt-1">Les classements apparaîtront une fois les scores juges publiés</p>
          </div>
        )}

        {/* ── STANDINGS TAB ── */}
        {!loading && activeTab === 'standings' && categoryGroups.length > 0 && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-sm text-slate-500">{categoryGroups.length} catégorie(s) affichée(s)</p>
              <div className="flex gap-2">
                <button onClick={expandAll} className="text-xs text-indigo-600 hover:underline">Tout développer</button>
                <span className="text-slate-300">|</span>
                <button onClick={collapseAll} className="text-xs text-indigo-600 hover:underline">Tout réduire</button>
              </div>
            </div>

            {categoryGroups.map(group => {
              const isExpanded = expandedCategories.has(group.key);
              const discCfg = DISCIPLINE_CONFIG[group.discipline] ?? { color: 'text-slate-600', bg: 'bg-slate-50', border: 'border-slate-200', icon: '🏅' };
              return (
                <div key={group.key} className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                  {/* Category Header */}
                  <button
                    onClick={() => toggleCategory(group.key)}
                    className="w-full flex items-center gap-3 px-4 py-3 hover:bg-slate-50 transition-colors text-left"
                  >
                    <DisciplineBadge discipline={group.discipline} />
                    <div className="flex-1 min-w-0">
                      <span className="font-semibold text-slate-800 text-sm">{group.category_name}</span>
                      <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                        {group.weight_category && <span className="text-xs text-slate-500">⚖️ {group.weight_category}</span>}
                        {group.belt_grade && <span className="text-xs text-slate-500">🥋 {group.belt_grade}</span>}
                        <span className="text-xs text-slate-400">{group.rows.length} athlète(s)</span>
                      </div>
                    </div>
                    {/* Mini podium preview */}
                    <div className="hidden sm:flex items-center gap-2">
                      {group.gold && <span className="text-xs bg-yellow-50 border border-yellow-200 rounded px-2 py-0.5 text-yellow-700 font-medium truncate max-w-[100px]">🥇 {group.gold.athlete_name}</span>}
                      {group.silver && <span className="text-xs bg-slate-50 border border-slate-200 rounded px-2 py-0.5 text-slate-600 font-medium truncate max-w-[100px]">🥈 {group.silver.athlete_name}</span>}
                      {group.bronze && <span className="text-xs bg-orange-50 border border-orange-200 rounded px-2 py-0.5 text-orange-700 font-medium truncate max-w-[100px]">🥉 {group.bronze.athlete_name}</span>}
                    </div>
                    {isExpanded ? <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" /> : <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />}
                  </button>

                  {/* Expanded rows */}
                  {isExpanded && (
                    <div className="border-t border-slate-100">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="bg-slate-50 text-xs text-slate-500 uppercase tracking-wide">
                            <th className="px-4 py-2 text-center w-12">#</th>
                            <th className="px-4 py-2 text-left">Athlète</th>
                            <th className="px-4 py-2 text-left hidden sm:table-cell">Club</th>
                            <th className="px-4 py-2 text-right">Score</th>
                            <th className="px-4 py-2 text-right hidden md:table-cell">Points</th>
                          </tr>
                        </thead>
                        <tbody>
                          {group.rows.map((row, idx) => {
                            const medalCfg = row.medal ? MEDAL_CONFIG[row.medal] : null;
                            return (
                              <tr
                                key={idx}
                                className={`border-t border-slate-100 ${
                                  row.medal === 'gold' ? 'bg-yellow-50' :
                                  row.medal === 'silver' ? 'bg-slate-50' :
                                  row.medal === 'bronze' ? 'bg-orange-50' : 'hover:bg-slate-50'
                                }`}
                              >
                                <td className="px-4 py-2.5 text-center">
                                  <RankBadge rank={row.final_rank} />
                                </td>
                                <td className="px-4 py-2.5">
                                  <div className="flex items-center gap-2">
                                    <span className="font-semibold text-slate-800">{row.athlete_name}</span>
                                    {medalCfg && (
                                      <span className={`text-xs px-1.5 py-0.5 rounded font-semibold ${medalCfg.badge}`}>
                                        {medalCfg.icon} {medalCfg.label}
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-xs text-slate-400 sm:hidden">{row.club_name}</div>
                                </td>
                                <td className="px-4 py-2.5 text-slate-500 hidden sm:table-cell">{row.club_name}</td>
                                <td className="px-4 py-2.5 text-right font-bold text-slate-800">
                                  {row.total_score != null ? row.total_score.toFixed(2) : '—'}
                                </td>
                                <td className="px-4 py-2.5 text-right text-indigo-600 font-semibold hidden md:table-cell">
                                  {row.ranking_points_awarded} pts
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* ── PODIUM TAB ── */}
        {!loading && activeTab === 'podium' && categoryGroups.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {categoryGroups.map(group => {
              const discCfg = DISCIPLINE_CONFIG[group.discipline] ?? { color: 'text-slate-600', bg: 'bg-slate-50', border: 'border-slate-200', icon: '🏅' };
              return (
                <div key={group.key} className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                  <div className={`px-4 py-3 border-b ${discCfg.bg} ${discCfg.border}`}>
                    <div className="flex items-center gap-2">
                      <span className="text-lg">{discCfg.icon}</span>
                      <div className="min-w-0">
                        <p className="font-bold text-slate-800 text-sm truncate">{group.category_name}</p>
                        <div className="flex gap-2 text-xs text-slate-500">
                          <span className={discCfg.color + ' font-semibold'}>{group.discipline === 'Cassé' ? 'Casse' : group.discipline}</span>
                          {group.weight_category && <span>⚖️ {group.weight_category}</span>}
                          {group.belt_grade && <span>🥋 {group.belt_grade}</span>}
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className="p-3 space-y-2">
                    {(['gold', 'silver', 'bronze'] as const).map(medal => {
                      const winner = group[medal];
                      const cfg = MEDAL_CONFIG[medal];
                      return (
                        <div key={medal} className={`flex items-center gap-3 p-2.5 rounded-lg border ${cfg.bg} ${cfg.border}`}>
                          <span className="text-xl shrink-0">{cfg.icon}</span>
                          {winner ? (
                            <div className="min-w-0 flex-1">
                              <p className="font-bold text-slate-800 text-sm truncate">{winner.athlete_name}</p>
                              <div className="flex items-center gap-2 mt-0.5">
                                <span className="text-xs text-slate-500 truncate">{winner.club_name}</span>
                                {winner.total_score != null && (
                                  <span className="text-xs font-bold text-slate-700 shrink-0">{winner.total_score.toFixed(2)}</span>
                                )}
                              </div>
                            </div>
                          ) : (
                            <span className="text-sm text-slate-400 italic">Non attribué</span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* ── CLUBS TAB ── */}
        {!loading && activeTab === 'clubs' && (
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            {clubSummary.length === 0 ? (
              <div className="text-center py-12 text-slate-400">
                <Users className="w-10 h-10 mx-auto mb-2 opacity-40" />
                <p>Aucun palmarès disponible</p>
              </div>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-slate-50 text-xs text-slate-500 uppercase tracking-wide border-b border-slate-200">
                    <th className="px-4 py-3 text-center w-12">Rang</th>
                    <th className="px-4 py-3 text-left">Club</th>
                    <th className="px-4 py-3 text-center">🥇</th>
                    <th className="px-4 py-3 text-center">🥈</th>
                    <th className="px-4 py-3 text-center">🥉</th>
                    <th className="px-4 py-3 text-center hidden sm:table-cell">Total Médailles</th>
                    <th className="px-4 py-3 text-right hidden md:table-cell">Points</th>
                    <th className="px-4 py-3 text-right hidden lg:table-cell">Athlètes</th>
                  </tr>
                </thead>
                <tbody>
                  {clubSummary.map((club, idx) => (
                    <tr
                      key={club.club_name}
                      className={`border-b border-slate-100 ${
                        idx === 0 ? 'bg-yellow-50' : idx === 1 ? 'bg-slate-50' : idx === 2 ? 'bg-orange-50' : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="px-4 py-3 text-center">
                        <RankBadge rank={club.rank} />
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-800">{club.club_name}</td>
                      <td className="px-4 py-3 text-center font-bold text-yellow-600">{club.gold || '—'}</td>
                      <td className="px-4 py-3 text-center font-bold text-slate-500">{club.silver || '—'}</td>
                      <td className="px-4 py-3 text-center font-bold text-orange-600">{club.bronze || '—'}</td>
                      <td className="px-4 py-3 text-center hidden sm:table-cell">
                        <span className="font-bold text-slate-700">{club.total_medals}</span>
                      </td>
                      <td className="px-4 py-3 text-right hidden md:table-cell font-semibold text-indigo-600">{club.total_points}</td>
                      <td className="px-4 py-3 text-right hidden lg:table-cell text-slate-500">{club.athletes}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
