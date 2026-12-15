'use client';
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { Trophy, Medal, Star, Swords, Zap, Search, RefreshCw, Loader2, ChevronDown, ChevronUp, Calendar, Award, Users, BarChart2, Crown, X, CheckCircle2 } from 'lucide-react';

export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────
type Discipline = 'all' | 'Kyorugi' | 'Poomsae' | 'Casse';
type MedalType = 'gold' | 'silver' | 'bronze' | null;

interface Competition {
  id: string;
  name: string;
  comp_type: string;
  date_start: string;
  date_end: string | null;
  city: string | null;
  status: string;
}

interface ResultEntry {
  id: string;
  competition_id: string;
  category_name: string;
  event_type: string;
  athlete_name: string;
  athlete_club: string | null;
  final_rank: number;
  medal: MedalType;
  total_score: number | null;
  ranking_points_awarded?: number;
  notes: string | null;
  publish_status?: string;
}

interface CategoryGroup {
  key: string;
  category_name: string;
  event_type: string;
  entries: ResultEntry[];
  expanded: boolean;
}

// ─── Config ───────────────────────────────────────────────────────────────────
const DISC_CONFIG: Record<string, { label: string; color: string; bg: string; border: string; icon: React.ReactNode }> = {
  Kyorugi: { label: 'Kyorugi', color: 'text-red-700',    bg: 'bg-red-50',    border: 'border-red-200',    icon: <Swords size={13} /> },
  kyorugi: { label: 'Kyorugi', color: 'text-red-700',    bg: 'bg-red-50',    border: 'border-red-200',    icon: <Swords size={13} /> },
  Poomsae: { label: 'Poomsae', color: 'text-violet-700', bg: 'bg-violet-50', border: 'border-violet-200', icon: <Star size={13} /> },
  poomsae: { label: 'Poomsae', color: 'text-violet-700', bg: 'bg-violet-50', border: 'border-violet-200', icon: <Star size={13} /> },
  Casse:   { label: 'Casse',   color: 'text-orange-700', bg: 'bg-orange-50', border: 'border-orange-200', icon: <Zap size={13} /> },
  casse:   { label: 'Casse',   color: 'text-orange-700', bg: 'bg-orange-50', border: 'border-orange-200', icon: <Zap size={13} /> },
};

const MEDAL_CONFIG: Record<string, { icon: string; label: string; bg: string; border: string; text: string; badge: string }> = {
  gold:   { icon: '🥇', label: 'Or',     bg: 'bg-yellow-50', border: 'border-yellow-300', text: 'text-yellow-700', badge: 'bg-yellow-100 text-yellow-800' },
  silver: { icon: '🥈', label: 'Argent', bg: 'bg-slate-50',  border: 'border-slate-300',  text: 'text-slate-600',  badge: 'bg-slate-100 text-slate-700' },
  bronze: { icon: '🥉', label: 'Bronze', bg: 'bg-orange-50', border: 'border-orange-300', text: 'text-orange-700', badge: 'bg-orange-100 text-orange-800' },
};

function RankBadge({ rank }: { rank: number }) {
  if (rank === 1) return <span className="text-xl">🥇</span>;
  if (rank === 2) return <span className="text-xl">🥈</span>;
  if (rank === 3) return <span className="text-xl">🥉</span>;
  return (
    <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-slate-100 text-slate-600 text-xs font-bold border border-slate-200">
      {rank}
    </span>
  );
}

function DisciplineBadge({ type }: { type: string }) {
  const cfg = DISC_CONFIG[type] ?? { label: type, color: 'text-slate-600', bg: 'bg-slate-50', border: 'border-slate-200', icon: null };
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border ${cfg.bg} ${cfg.border} ${cfg.color}`}>
      {cfg.icon}{cfg.label}
    </span>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────
export default function UnifiedCompetitionResultsPage() {
  const supabase = createClient();
  const { user } = useAuth();
  const { toasts, addToast, removeToast } = useToast();

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedComp, setSelectedComp] = useState<string>('');
  const [activeComp, setActiveComp] = useState<Competition | null>(null);
  const [allResults, setAllResults] = useState<ResultEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingComps, setLoadingComps] = useState(true);

  // Filters
  const [disciplineFilter, setDisciplineFilter] = useState<Discipline>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [expandedCategories, setExpandedCategories] = useState<Set<string>>(new Set());

  // ── Load competitions ──────────────────────────────────────────────────────
  const loadCompetitions = useCallback(async () => {
    setLoadingComps(true);
    try {
      let q = supabase
        .from('competitions')
        .select('id, name, comp_type, date_start, date_end, city, status')
        .order('date_start', { ascending: false });

      if (dateFrom) q = q.gte('date_start', dateFrom);
      if (dateTo)   q = q.lte('date_start', dateTo);

      const { data, error } = await q;
      if (error) throw error;
      setCompetitions(data ?? []);
    } catch (e: any) {
      addToast('Erreur chargement compétitions: ' + e.message, 'error');
    } finally {
      setLoadingComps(false);
    }
  }, [dateFrom, dateTo]);

  useEffect(() => { loadCompetitions(); }, [loadCompetitions]);

  // ── Load results for selected competition ──────────────────────────────────
  const loadResults = useCallback(async (compId: string) => {
    if (!compId) { setAllResults([]); return; }
    setLoading(true);
    setAllResults([]);
    try {
      // Query competition_final_results (published only for athletes/coaches)
      const { data: finalData, error: finalErr } = await supabase
        .from('competition_final_results')
        .select('id, competition_id, category_name, event_type, athlete_name, athlete_club, final_rank, medal, total_score, ranking_points_awarded, notes, publish_status')
        .eq('competition_id', compId)
        .eq('publish_status', 'published')
        .order('category_name')
        .order('final_rank');

      if (finalErr) throw finalErr;

      const { data: workflowState, error: workflowError } = await supabase
        .from('competition_workflow_states')
        .select('phase')
        .eq('competition_id', compId)
        .maybeSingle();
      if (workflowError) throw workflowError;
      if (workflowState?.phase !== 'published') {
        setAllResults([]);
        setExpandedCategories(new Set());
        return;
      }

      const results: ResultEntry[] = (finalData ?? []).map((r: any) => ({
        id: r.id,
        competition_id: r.competition_id,
        category_name: r.category_name,
        event_type: r.event_type,
        athlete_name: r.athlete_name,
        athlete_club: r.athlete_club,
        final_rank: r.final_rank,
        medal: r.medal,
        total_score: r.total_score,
        ranking_points_awarded: r.ranking_points_awarded,
        notes: r.notes,
        publish_status: r.publish_status,
      }));

      setAllResults(results);
      // Auto-expand all categories
      const cats = new Set(results.map(r => `${r.category_name}__${r.event_type}`));
      setExpandedCategories(cats);
    } catch (e: any) {
      addToast('Erreur chargement résultats: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selectedComp) {
      const comp = competitions.find(c => c.id === selectedComp) ?? null;
      setActiveComp(comp);
      loadResults(selectedComp);
    } else {
      setActiveComp(null);
      setAllResults([]);
    }
  }, [selectedComp, competitions, loadResults]);

  // ── Filtered & grouped results ─────────────────────────────────────────────
  const filteredResults = useMemo(() => {
    return allResults.filter(r => {
      if (disciplineFilter !== 'all') {
        const norm = r.event_type?.toLowerCase();
        if (norm !== disciplineFilter.toLowerCase()) return false;
      }
      if (searchQuery.trim()) {
        let q = searchQuery.toLowerCase();
        if (
          !r.athlete_name?.toLowerCase().includes(q) &&
          !r.athlete_club?.toLowerCase().includes(q) &&
          !r.category_name?.toLowerCase().includes(q)
        ) return false;
      }
      return true;
    });
  }, [allResults, disciplineFilter, searchQuery]);

  const categoryGroups = useMemo<CategoryGroup[]>(() => {
    const map = new Map<string, CategoryGroup>();
    filteredResults.forEach(r => {
      const key = `${r.category_name}__${r.event_type}`;
      if (!map.has(key)) {
        map.set(key, {
          key,
          category_name: r.category_name,
          event_type: r.event_type,
          entries: [],
          expanded: expandedCategories.has(key),
        });
      }
      map.get(key)!.entries.push(r);
    });
    return Array.from(map.values()).sort((a, b) => a.category_name.localeCompare(b.category_name));
  }, [filteredResults, expandedCategories]);

  // ── Medal summary ──────────────────────────────────────────────────────────
  const medalSummary = useMemo(() => {
    const gold   = filteredResults.filter(r => r.medal === 'gold').length;
    const silver = filteredResults.filter(r => r.medal === 'silver').length;
    const bronze = filteredResults.filter(r => r.medal === 'bronze').length;
    const total  = filteredResults.length;
    const cats   = categoryGroups.length;
    return { gold, silver, bronze, total, cats };
  }, [filteredResults, categoryGroups]);

  // ── Podium (top 3 per discipline) ─────────────────────────────────────────
  const podiumEntries = useMemo(() => {
    return filteredResults.filter(r => r.medal !== null).slice(0, 12);
  }, [filteredResults]);

  const toggleCategory = (key: string) => {
    setExpandedCategories(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  };

  const expandAll  = () => setExpandedCategories(new Set(categoryGroups.map(g => g.key)));
  const collapseAll = () => setExpandedCategories(new Set());

  // ─── Render ────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 py-6 space-y-6">

        {/* ── Page Header ── */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
              <Trophy className="text-yellow-500" size={26} />
              Résultats des Compétitions
            </h1>
            <p className="text-sm text-slate-500 mt-0.5">
              Consultez les résultats publiés, podiums de médailles et classements par catégorie
            </p>
          </div>
          <button
            onClick={loadCompetitions}
            className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 bg-white text-slate-600 text-sm hover:bg-slate-50 transition-colors"
          >
            <RefreshCw size={14} />
            Actualiser
          </button>
        </div>

        {/* ── Filters Row ── */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {/* Competition selector */}
            <div className="lg:col-span-2">
              <label className="block text-xs font-semibold text-slate-500 mb-1 uppercase tracking-wide">
                Compétition
              </label>
              {loadingComps ? (
                <div className="flex items-center gap-2 h-10 px-3 rounded-lg border border-slate-200 bg-slate-50 text-slate-400 text-sm">
                  <Loader2 size={14} className="animate-spin" /> Chargement…
                </div>
              ) : (
                <select
                  value={selectedComp}
                  onChange={e => setSelectedComp(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 bg-white text-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">— Sélectionner une compétition —</option>
                  {competitions.map(c => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({new Date(c.date_start).toLocaleDateString('fr-FR')}{c.city ? ` — ${c.city}` : ''})
                    </option>
                  ))}
                </select>
              )}
            </div>

            {/* Discipline filter */}
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1 uppercase tracking-wide">
                Discipline
              </label>
              <select
                value={disciplineFilter}
                onChange={e => setDisciplineFilter(e.target.value as Discipline)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 bg-white text-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="all">Toutes les disciplines</option>
                <option value="Kyorugi">Kyorugi</option>
                <option value="Poomsae">Poomsae</option>
                <option value="Casse">Casse</option>
              </select>
            </div>

            {/* Search */}
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1 uppercase tracking-wide">
                Recherche
              </label>
              <div className="relative">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  placeholder="Athlète, club, catégorie…"
                  className="w-full h-10 pl-8 pr-3 rounded-lg border border-slate-200 bg-white text-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                {searchQuery && (
                  <button onClick={() => setSearchQuery('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">
                    <X size={13} />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Date range */}
          <div className="flex flex-wrap items-center gap-3 mt-3 pt-3 border-t border-slate-100">
            <span className="flex items-center gap-1 text-xs font-semibold text-slate-500 uppercase tracking-wide">
              <Calendar size={13} /> Période
            </span>
            <div className="flex items-center gap-2">
              <input
                type="date"
                value={dateFrom}
                onChange={e => setDateFrom(e.target.value)}
                className="h-8 px-2 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <span className="text-slate-400 text-xs">→</span>
              <input
                type="date"
                value={dateTo}
                onChange={e => setDateTo(e.target.value)}
                className="h-8 px-2 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            {(dateFrom || dateTo) && (
              <button
                onClick={() => { setDateFrom(''); setDateTo(''); }}
                className="text-xs text-red-500 hover:text-red-700 flex items-center gap-1"
              >
                <X size={11} /> Effacer dates
              </button>
            )}
          </div>
        </div>

        {/* ── No competition selected ── */}
        {!selectedComp && !loading && (
          <div className="bg-white rounded-xl border border-slate-200 p-12 text-center shadow-sm">
            <Trophy size={48} className="mx-auto text-slate-300 mb-3" />
            <p className="text-slate-500 font-medium">Sélectionnez une compétition pour afficher les résultats publiés</p>
            <p className="text-slate-400 text-sm mt-1">Les résultats sont visibles dès leur publication par le staff</p>
          </div>
        )}

        {/* ── Loading ── */}
        {loading && (
          <div className="bg-white rounded-xl border border-slate-200 p-12 text-center shadow-sm">
            <Loader2 size={36} className="mx-auto text-blue-500 animate-spin mb-3" />
            <p className="text-slate-500">Chargement des résultats…</p>
          </div>
        )}

        {/* ── Results content ── */}
        {selectedComp && !loading && (
          <>
            {/* Competition info banner */}
            {activeComp && (
              <div className="bg-gradient-to-r from-slate-800 to-slate-700 rounded-xl p-4 text-white shadow-sm">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-bold">{activeComp.name}</h2>
                    <p className="text-slate-300 text-sm mt-0.5">
                      {new Intl.DateTimeFormat('fr-CI', { timeZone: 'Africa/Abidjan', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(activeComp.date_start))}
                      {activeComp.city && ` — ${activeComp.city}`}
                      {activeComp.comp_type && ` · ${activeComp.comp_type}`}
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 text-xs font-semibold">
                    <CheckCircle2 size={12} /> Résultats publiés
                  </span>
                </div>
              </div>
            )}

            {/* No published results */}
            {allResults.length === 0 && (
              <div className="bg-white rounded-xl border border-slate-200 p-12 text-center shadow-sm">
                <Award size={48} className="mx-auto text-slate-300 mb-3" />
                <p className="text-slate-500 font-medium">Aucun résultat publié pour cette compétition</p>
                <p className="text-slate-400 text-sm mt-1">Les résultats apparaîtront ici une fois publiés par le staff</p>
              </div>
            )}

            {allResults.length > 0 && (
              <>
                {/* ── KPI Row ── */}
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                  {[
                    { label: 'Athlètes classés', value: medalSummary.total, icon: <Users size={18} className="text-blue-500" />, bg: 'bg-blue-50', border: 'border-blue-100' },
                    { label: 'Catégories',        value: medalSummary.cats, icon: <BarChart2 size={18} className="text-slate-500" />, bg: 'bg-slate-50', border: 'border-slate-200' },
                    { label: 'Médailles Or',      value: medalSummary.gold,   icon: <span className="text-lg">🥇</span>, bg: 'bg-yellow-50', border: 'border-yellow-100' },
                    { label: 'Médailles Argent',  value: medalSummary.silver, icon: <span className="text-lg">🥈</span>, bg: 'bg-slate-50',  border: 'border-slate-200' },
                    { label: 'Médailles Bronze',  value: medalSummary.bronze, icon: <span className="text-lg">🥉</span>, bg: 'bg-orange-50', border: 'border-orange-100' },
                  ].map((kpi, i) => (
                    <div key={i} className={`${kpi.bg} border ${kpi.border} rounded-xl p-3 flex items-center gap-3`}>
                      <div className="flex-shrink-0">{kpi.icon}</div>
                      <div>
                        <p className="text-xl font-bold text-slate-800">{kpi.value}</p>
                        <p className="text-xs text-slate-500 leading-tight">{kpi.label}</p>
                      </div>
                    </div>
                  ))}
                </div>

                {/* ── Podium Section ── */}
                {podiumEntries.length > 0 && (
                  <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                    <div className="px-5 py-3 border-b border-slate-100 flex items-center gap-2">
                      <Crown size={16} className="text-yellow-500" />
                      <h3 className="font-semibold text-slate-700 text-sm">Podium des Médailles</h3>
                    </div>
                    <div className="p-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        {podiumEntries.map((entry, i) => {
                          const mc = entry.medal ? MEDAL_CONFIG[entry.medal] : null;
                          if (!mc) return null;
                          return (
                            <div key={entry.id ?? i} className={`flex items-center gap-3 p-3 rounded-lg border ${mc.bg} ${mc.border}`}>
                              <span className="text-2xl flex-shrink-0">{mc.icon}</span>
                              <div className="min-w-0 flex-1">
                                <p className="font-semibold text-slate-800 text-sm truncate">{entry.athlete_name}</p>
                                <p className="text-xs text-slate-500 truncate">{entry.athlete_club ?? '—'}</p>
                                <div className="flex items-center gap-1.5 mt-1">
                                  <DisciplineBadge type={entry.event_type} />
                                  <span className="text-xs text-slate-400 truncate">{entry.category_name}</span>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}

                {/* ── Category Rankings ── */}
                <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                  <div className="px-5 py-3 border-b border-slate-100 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <BarChart2 size={16} className="text-blue-500" />
                      <h3 className="font-semibold text-slate-700 text-sm">
                        Classements par Catégorie
                        <span className="ml-2 text-xs font-normal text-slate-400">({categoryGroups.length} catégorie{categoryGroups.length !== 1 ? 's' : ''})</span>
                      </h3>
                    </div>
                    <div className="flex items-center gap-2">
                      <button onClick={expandAll}   className="text-xs text-blue-600 hover:text-blue-800 font-medium">Tout ouvrir</button>
                      <span className="text-slate-300">|</span>
                      <button onClick={collapseAll} className="text-xs text-slate-500 hover:text-slate-700 font-medium">Tout fermer</button>
                    </div>
                  </div>

                  {categoryGroups.length === 0 ? (
                    <div className="p-8 text-center text-slate-400 text-sm">
                      Aucune catégorie ne correspond aux filtres sélectionnés
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {categoryGroups.map(group => {
                        const isExpanded = expandedCategories.has(group.key);
                        const discCfg = DISC_CONFIG[group.event_type] ?? DISC_CONFIG['Kyorugi'];
                        return (
                          <div key={group.key}>
                            {/* Category header */}
                            <button
                              onClick={() => toggleCategory(group.key)}
                              className="w-full flex items-center justify-between px-5 py-3 hover:bg-slate-50 transition-colors text-left"
                            >
                              <div className="flex items-center gap-3">
                                <DisciplineBadge type={group.event_type} />
                                <span className="font-semibold text-slate-700 text-sm">{group.category_name}</span>
                                <span className="text-xs text-slate-400">{group.entries.length} athlète{group.entries.length !== 1 ? 's' : ''}</span>
                              </div>
                              <div className="flex items-center gap-2">
                                {/* Medal mini-summary */}
                                <div className="hidden sm:flex items-center gap-1">
                                  {(['gold', 'silver', 'bronze'] as const).map(m => {
                                    const count = group.entries.filter(e => e.medal === m).length;
                                    if (!count) return null;
                                    return (
                                      <span key={m} className="text-sm">{MEDAL_CONFIG[m].icon}</span>
                                    );
                                  })}
                                </div>
                                {isExpanded ? <ChevronUp size={16} className="text-slate-400" /> : <ChevronDown size={16} className="text-slate-400" />}
                              </div>
                            </button>

                            {/* Category entries table */}
                            {isExpanded && (
                              <div className="px-5 pb-4">
                                <div className="rounded-lg border border-slate-200 overflow-hidden">
                                  <table className="w-full text-sm">
                                    <thead>
                                      <tr className="bg-slate-50 border-b border-slate-200">
                                        <th className="text-left px-3 py-2 text-xs font-semibold text-slate-500 uppercase tracking-wide w-16">Rang</th>
                                        <th className="text-left px-3 py-2 text-xs font-semibold text-slate-500 uppercase tracking-wide">Athlète</th>
                                        <th className="text-left px-3 py-2 text-xs font-semibold text-slate-500 uppercase tracking-wide hidden sm:table-cell">Club</th>
                                        <th className="text-center px-3 py-2 text-xs font-semibold text-slate-500 uppercase tracking-wide hidden md:table-cell">Score</th>
                                        <th className="text-center px-3 py-2 text-xs font-semibold text-slate-500 uppercase tracking-wide hidden lg:table-cell">Points</th>
                                        <th className="text-center px-3 py-2 text-xs font-semibold text-slate-500 uppercase tracking-wide w-20">Médaille</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                      {group.entries.map((entry, idx) => {
                                        const mc = entry.medal ? MEDAL_CONFIG[entry.medal] : null;
                                        return (
                                          <tr
                                            key={entry.id ?? idx}
                                            className={`transition-colors ${mc ? mc.bg : 'hover:bg-slate-50'}`}
                                          >
                                            <td className="px-3 py-2.5 text-center">
                                              <RankBadge rank={entry.final_rank} />
                                            </td>
                                            <td className="px-3 py-2.5">
                                              <span className="font-semibold text-slate-800">{entry.athlete_name}</span>
                                              {/* Club shown inline on mobile */}
                                              <span className="sm:hidden block text-xs text-slate-500">{entry.athlete_club ?? '—'}</span>
                                            </td>
                                            <td className="px-3 py-2.5 text-slate-600 hidden sm:table-cell">{entry.athlete_club ?? '—'}</td>
                                            <td className="px-3 py-2.5 text-center text-slate-600 hidden md:table-cell">
                                              {entry.total_score != null ? entry.total_score.toFixed(2) : '—'}
                                            </td>
                                            <td className="px-3 py-2.5 text-center hidden lg:table-cell">
                                              {entry.ranking_points_awarded != null ? (
                                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-50 border border-blue-100 text-blue-700 text-xs font-semibold">
                                                  +{entry.ranking_points_awarded} pts
                                                </span>
                                              ) : '—'}
                                            </td>
                                            <td className="px-3 py-2.5 text-center">
                                              {mc ? (
                                                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border ${mc.badge} ${mc.border}`}>
                                                  {mc.icon} {mc.label}
                                                </span>
                                              ) : (
                                                <span className="text-slate-400 text-xs">—</span>
                                              )}
                                            </td>
                                          </tr>
                                        );
                                      })}
                                    </tbody>
                                  </table>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
