'use client';
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import TopBar from '@/components/TopBar';
import { ToastContainer, useToast } from '@/components/ui/Toast';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { exportStandings, type ExportDataset, type ExportFormat } from '@/lib/standingsExport';
import { Trophy, Medal, Search, ChevronDown, ChevronUp, TrendingUp, Users, BarChart2, Award, Loader2, RefreshCw, Globe, Target, Activity, Shield, Hash, Download, FileText, FileSpreadsheet, FileJson } from 'lucide-react';

export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────
type Discipline = 'all' | 'kyorugi' | 'poomsae' | 'casse';
type MedalType = 'gold' | 'silver' | 'bronze' | null;

interface Competition {
  id: string;
  name: string;
  comp_type: string | null;
  date_start: string | null;
  date_end: string | null;
  city: string | null;
  status: string;
}

interface BracketResult {
  id: string;
  pool_label: string;
  discipline: string;
  age_category: string;
  gender: string;
  weight_min: number | null;
  weight_max: number | null;
  bracket_status: string;
  athlete_count: number;
}

interface FinalStanding {
  id: string;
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
}

interface CategoryGroup {
  key: string;
  discipline: string;
  category_name: string;
  weight_category: string | null;
  belt_grade: string | null;
  rows: FinalStanding[];
  gold: FinalStanding | null;
  silver: FinalStanding | null;
  bronze: FinalStanding | null;
  isExpanded: boolean;
}

interface ClubSummary {
  club_name: string;
  gold: number;
  silver: number;
  bronze: number;
  total_medals: number;
  total_points: number;
  athletes: number;
}

interface PerformanceEntry {
  athlete_name: string;
  club_name: string;
  discipline: string;
  category_name: string;
  final_rank: number;
  medal: MedalType;
  ranking_points_awarded: number;
  competition_name: string;
  competition_date: string | null;
}

interface HistoryRow {
  competition_id: string;
  competition_name: string;
  competition_date: string | null;
  competition_city: string | null;
  discipline: string;
  category_name: string;
  athlete_name: string;
  club_name: string;
  final_rank: number;
  medal: MedalType;
  ranking_points_awarded: number;
}

interface TournamentRecord {
  id: string;
  name: string;
  city: string | null;
  date: string | null;
  status: string;
  athletes: number;
  categories: number;
  gold: number;
  silver: number;
  bronze: number;
  topClub: string | null;
  champions: { athlete_name: string; club_name: string; category_name: string; discipline: string }[];
}

interface AthleteCareer {
  athlete_name: string;
  club_name: string;
  gold: number;
  silver: number;
  bronze: number;
  total_points: number;
  tournaments: number;
  results: HistoryRow[];
}

// ─── Constants ────────────────────────────────────────────────────────────────
const DISCIPLINE_CONFIG: Record<string, { color: string; bg: string; border: string; icon: string; label: string }> = {
  kyorugi: { color: 'text-red-700',    bg: 'bg-red-50',    border: 'border-red-200',    icon: '🥊', label: 'Kyorugi' },
  poomsae: { color: 'text-violet-700', bg: 'bg-violet-50', border: 'border-violet-200', icon: '🌀', label: 'Poomsae' },
  casse:   { color: 'text-orange-700', bg: 'bg-orange-50', border: 'border-orange-200', icon: '🪵', label: 'Casse' },
  Kyorugi: { color: 'text-red-700',    bg: 'bg-red-50',    border: 'border-red-200',    icon: '🥊', label: 'Kyorugi' },
  Poomsae: { color: 'text-violet-700', bg: 'bg-violet-50', border: 'border-violet-200', icon: '🌀', label: 'Poomsae' },
  'Cassé': { color: 'text-orange-700', bg: 'bg-orange-50', border: 'border-orange-200', icon: '🪵', label: 'Casse' },
};

const MEDAL_CONFIG = {
  gold:   { icon: '🥇', label: 'Or',     bg: 'bg-yellow-50',  border: 'border-yellow-300', text: 'text-yellow-700',  badge: 'bg-yellow-100 text-yellow-800' },
  silver: { icon: '🥈', label: 'Argent', bg: 'bg-slate-50',   border: 'border-slate-300',  text: 'text-slate-600',   badge: 'bg-slate-100 text-slate-700' },
  bronze: { icon: '🥉', label: 'Bronze', bg: 'bg-orange-50',  border: 'border-orange-300', text: 'text-orange-700',  badge: 'bg-orange-100 text-orange-800' },
};

// ─── Sub-components ───────────────────────────────────────────────────────────
function RankBadge({ rank }: { rank: number }) {
  if (rank === 1) return <div className="w-8 h-8 rounded-full flex items-center justify-center text-base bg-yellow-50 border-2 border-yellow-300 shrink-0">🥇</div>;
  if (rank === 2) return <div className="w-8 h-8 rounded-full flex items-center justify-center text-base bg-slate-50 border-2 border-slate-300 shrink-0">🥈</div>;
  if (rank === 3) return <div className="w-8 h-8 rounded-full flex items-center justify-center text-base bg-orange-50 border-2 border-orange-300 shrink-0">🥉</div>;
  return (
    <div className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold bg-slate-100 border-2 border-slate-200 text-slate-600 shrink-0">
      {rank}
    </div>
  );
}

function DisciplineBadge({ discipline }: { discipline: string }) {
  const cfg = DISCIPLINE_CONFIG[discipline] ?? { color: 'text-slate-600', bg: 'bg-slate-50', border: 'border-slate-200', icon: '🏅', label: discipline };
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border ${cfg.bg} ${cfg.border} ${cfg.color}`}>
      {cfg.icon} {cfg.label}
    </span>
  );
}

function MedalBadge({ medal }: { medal: MedalType }) {
  if (!medal) return null;
  const cfg = MEDAL_CONFIG[medal];
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold ${cfg.badge}`}>
      {cfg.icon} {cfg.label}
    </span>
  );
}

function StatCard({ icon, label, value, sub, color }: { icon: React.ReactNode; label: string; value: string | number; sub?: string; color: string }) {
  return (
    <div className={`rounded-xl border p-4 flex items-start gap-3 bg-white shadow-sm`}>
      <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${color} shrink-0`}>{icon}</div>
      <div>
        <p className="text-xs text-slate-500 font-medium">{label}</p>
        <p className="text-2xl font-bold text-slate-800 leading-tight">{value}</p>
        {sub && <p className="text-xs text-slate-400 mt-0.5">{sub}</p>}
      </div>
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────
export default function TournamentPublicResultsPage() {
  const supabase = createClient();
  const { addToast, toasts, removeToast } = useToast();
  const { profile, isSuperAdmin } = useAuth();
  const canExport = isSuperAdmin || ['federation', 'ligue', 'maitre'].includes(profile?.role ?? '');
  const [exportDataset, setExportDataset] = useState<ExportDataset>('standings');
  const [exportingFormat, setExportingFormat] = useState<ExportFormat | null>(null);

  // State
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedCompId, setSelectedCompId] = useState<string>('');
  const [selectedComp, setSelectedComp] = useState<Competition | null>(null);
  const [standings, setStandings] = useState<FinalStanding[]>([]);
  const [bracketResults, setBracketResults] = useState<BracketResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingComps, setLoadingComps] = useState(true);
  const [activeTab, setActiveTab] = useState<'rankings' | 'brackets' | 'progression' | 'clubs' | 'history' | 'athletes'>('rankings');
  const [disciplineFilter, setDisciplineFilter] = useState<Discipline>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedCategories, setExpandedCategories] = useState<Set<string>>(new Set());
  const [historyRows, setHistoryRows] = useState<HistoryRow[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historySearch, setHistorySearch] = useState('');
  const [expandedTournaments, setExpandedTournaments] = useState<Set<string>>(new Set());
  const [expandedAthletes, setExpandedAthletes] = useState<Set<string>>(new Set());

  // Load competitions (completed ones)
  const loadCompetitions = useCallback(async () => {
    setLoadingComps(true);
    try {
      const { data, error } = await supabase
        .from('competitions')
        .select('id, name, comp_type, date_start, date_end, city, status')
        .in('status', ['terminée', 'à venir'])
        .order('date_start', { ascending: false })
        .limit(50);
      if (error) throw error;
      const list = (data ?? []) as Competition[];
      setCompetitions(list);
      if (list.length > 0) {
        setSelectedCompId(list[0].id);
        setSelectedComp(list[0]);
      }
    } catch {
      // Fallback: load all competitions
      try {
        const { data } = await supabase
          .from('competitions')
          .select('id, name, comp_type, date_start, date_end, city, status')
          .order('date_start', { ascending: false })
          .limit(50);
        const list = (data ?? []) as Competition[];
        setCompetitions(list);
        if (list.length > 0) {
          setSelectedCompId(list[0].id);
          setSelectedComp(list[0]);
        }
      } catch {
        addToast('Impossible de charger les compétitions', 'error');
      }
    } finally {
      setLoadingComps(false);
    }
  }, [supabase, addToast]);

  // Load results for selected competition
  const loadResults = useCallback(async (compId: string) => {
    if (!compId) return;
    setLoading(true);
    try {
      // Load final standings
      const { data: standingsData } = await supabase
        .from('official_final_standings')
        .select('*')
        .eq('competition_id', compId)
        .order('final_rank', { ascending: true });

      // Load bracket sessions (pools)
      const { data: bracketsData } = await supabase
        .from('bracket_generation_sessions')
        .select('id, pool_label:category_name, discipline')
        .eq('competition_id', compId)
        .order('category_name', { ascending: true });

      setStandings((standingsData ?? []) as FinalStanding[]);
      setBracketResults((bracketsData ?? []) as BracketResult[]);
    } catch {
      addToast('Erreur lors du chargement des résultats', 'error');
    } finally {
      setLoading(false);
    }
  }, [supabase, addToast]);

  useEffect(() => { loadCompetitions(); }, [loadCompetitions]);
  useEffect(() => { if (selectedCompId) loadResults(selectedCompId); }, [selectedCompId, loadResults]);

  // Load historical standings across all completed competitions
  useEffect(() => {
    if (activeTab !== 'history' && activeTab !== 'athletes') return;
    if (competitions.length === 0) return;
    let cancelled = false;
    const loadHistory = async () => {
      setHistoryLoading(true);
      try {
        const ids = competitions.map(c => c.id);
        const { data } = await supabase
          .from('official_final_standings')
          .select('competition_id, competition_name, competition_date, competition_city, discipline, category_name, athlete_name, club_name, final_rank, medal, ranking_points_awarded')
          .in('competition_id', ids)
          .order('final_rank', { ascending: true })
          .limit(5000);
        if (!cancelled) setHistoryRows((data ?? []) as HistoryRow[]);
      } catch {
        if (!cancelled) addToast("Erreur lors du chargement de l'historique", 'error');
      } finally {
        if (!cancelled) setHistoryLoading(false);
      }
    };
    loadHistory();
    return () => { cancelled = true; };
  }, [activeTab, competitions, supabase, addToast]);

  // Derived data
  const filteredStandings = useMemo(() => {
    return standings.filter(s => {
      const matchesDiscipline = disciplineFilter === 'all' ||
        s.discipline?.toLowerCase() === disciplineFilter.toLowerCase();
      const matchesSearch = !searchQuery ||
        s.athlete_name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        s.club_name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        s.category_name?.toLowerCase().includes(searchQuery.toLowerCase());
      return matchesDiscipline && matchesSearch;
    });
  }, [standings, disciplineFilter, searchQuery]);

  const categoryGroups = useMemo((): CategoryGroup[] => {
    const map = new Map<string, CategoryGroup>();
    filteredStandings.forEach(row => {
      const key = `${row.discipline}__${row.category_name}__${row.weight_category ?? ''}`;
      if (!map.has(key)) {
        map.set(key, {
          key,
          discipline: row.discipline,
          category_name: row.category_name,
          weight_category: row.weight_category,
          belt_grade: row.belt_grade,
          rows: [],
          gold: null,
          silver: null,
          bronze: null,
          isExpanded: false,
        });
      }
      const grp = map.get(key)!;
      grp.rows.push(row);
      if (row.medal === 'gold') grp.gold = row;
      if (row.medal === 'silver') grp.silver = row;
      if (row.medal === 'bronze') grp.bronze = row;
    });
    return Array.from(map.values()).sort((a, b) => a.discipline.localeCompare(b.discipline) || a.category_name.localeCompare(b.category_name));
  }, [filteredStandings]);

  const clubSummaries = useMemo((): ClubSummary[] => {
    const map = new Map<string, ClubSummary>();
    standings.forEach(s => {
      const club = s.club_name || 'Club Inconnu';
      if (!map.has(club)) {
        map.set(club, { club_name: club, gold: 0, silver: 0, bronze: 0, total_medals: 0, total_points: 0, athletes: 0 });
      }
      const c = map.get(club)!;
      if (s.medal === 'gold') { c.gold++; c.total_medals++; }
      if (s.medal === 'silver') { c.silver++; c.total_medals++; }
      if (s.medal === 'bronze') { c.bronze++; c.total_medals++; }
      c.total_points += s.ranking_points_awarded ?? 0;
      c.athletes++;
    });
    return Array.from(map.values()).sort((a, b) => b.gold - a.gold || b.silver - a.silver || b.bronze - a.bronze);
  }, [standings]);

  const performanceEntries = useMemo((): PerformanceEntry[] => {
    return filteredStandings
      .filter(s => s.medal !== null)
      .map(s => ({
        athlete_name: s.athlete_name,
        club_name: s.club_name,
        discipline: s.discipline,
        category_name: s.category_name,
        final_rank: s.final_rank,
        medal: s.medal,
        ranking_points_awarded: s.ranking_points_awarded,
        competition_name: s.competition_name ?? selectedComp?.name ?? '',
        competition_date: s.competition_date ?? selectedComp?.date_start ?? null,
      }))
      .sort((a, b) => a.final_rank - b.final_rank);
  }, [filteredStandings, selectedComp]);

  const tournamentRecords = useMemo((): TournamentRecord[] => {
    return competitions.map(c => {
      const rows = historyRows.filter(r => r.competition_id === c.id);
      const clubGold = new Map<string, number>();
      rows.forEach(r => {
        if (r.medal === 'gold') clubGold.set(r.club_name || 'Club Inconnu', (clubGold.get(r.club_name || 'Club Inconnu') ?? 0) + 1);
      });
      const topClub = Array.from(clubGold.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
      return {
        id: c.id,
        name: c.name,
        city: c.city,
        date: c.date_start,
        status: c.status,
        athletes: new Set(rows.map(r => r.athlete_name)).size,
        categories: new Set(rows.map(r => `${r.discipline}__${r.category_name}`)).size,
        gold: rows.filter(r => r.medal === 'gold').length,
        silver: rows.filter(r => r.medal === 'silver').length,
        bronze: rows.filter(r => r.medal === 'bronze').length,
        topClub,
        champions: rows
          .filter(r => r.medal === 'gold')
          .map(r => ({ athlete_name: r.athlete_name, club_name: r.club_name, category_name: r.category_name, discipline: r.discipline })),
      };
    }).filter(t => !historySearch || t.name.toLowerCase().includes(historySearch.toLowerCase()) || (t.city ?? '').toLowerCase().includes(historySearch.toLowerCase()));
  }, [competitions, historyRows, historySearch]);

  const athleteCareers = useMemo((): AthleteCareer[] => {
    const map = new Map<string, AthleteCareer>();
    historyRows.forEach(r => {
      if (!r.athlete_name) return;
      const key = `${r.athlete_name}__${r.club_name ?? ''}`;
      if (!map.has(key)) {
        map.set(key, { athlete_name: r.athlete_name, club_name: r.club_name, gold: 0, silver: 0, bronze: 0, total_points: 0, tournaments: 0, results: [] });
      }
      const a = map.get(key)!;
      if (r.medal === 'gold') a.gold++;
      if (r.medal === 'silver') a.silver++;
      if (r.medal === 'bronze') a.bronze++;
      a.total_points += r.ranking_points_awarded ?? 0;
      a.results.push(r);
    });
    return Array.from(map.values())
      .map(a => ({
        ...a,
        tournaments: new Set(a.results.map(r => r.competition_id)).size,
        results: [...a.results].sort((x, y) => (y.competition_date ?? '').localeCompare(x.competition_date ?? '')),
      }))
      .filter(a => a.gold + a.silver + a.bronze > 0)
      .filter(a => !historySearch || a.athlete_name.toLowerCase().includes(historySearch.toLowerCase()) || (a.club_name ?? '').toLowerCase().includes(historySearch.toLowerCase()))
      .sort((x, y) => y.gold - x.gold || y.silver - x.silver || y.bronze - x.bronze || y.total_points - x.total_points);
  }, [historyRows, historySearch]);

  const stats = useMemo(() => ({
    totalAthletes: new Set(standings.map(s => s.athlete_name)).size,
    totalCategories: new Set(standings.map(s => s.category_name)).size,
    totalMedals: standings.filter(s => s.medal !== null).length,
    totalClubs: new Set(standings.map(s => s.club_name)).size,
    completedPools: bracketResults.filter(b => b.bracket_status === 'completed').length,
    totalPools: bracketResults.length,
  }), [standings, bracketResults]);

  const toggleCategory = (key: string) => {
    setExpandedCategories(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleCompChange = (id: string) => {
    setSelectedCompId(id);
    const comp = competitions.find(c => c.id === id) ?? null;
    setSelectedComp(comp);
    setSearchQuery('');
    setDisciplineFilter('all');
  };

  const handleExport = async (format: ExportFormat) => {
    if (!selectedComp || standings.length === 0 || exportingFormat) return;
    setExportingFormat(format);
    try {
      const count = await exportStandings(format, exportDataset, standings, {
        competitionName: selectedComp.name,
        city: selectedComp.city,
        dateStart: selectedComp.date_start,
        dateEnd: selectedComp.date_end,
      });
      if (count === 0) {
        addToast('Aucune donnée à exporter pour cette sélection', 'error');
      } else {
        addToast(`Export ${format.toUpperCase()} généré (${count} lignes)`, 'success');
      }
    } catch {
      addToast(`Erreur lors de l'export ${format.toUpperCase()}`, 'error');
    } finally {
      setExportingFormat(null);
    }
  };

  const formatDate = (d: string | null) => {
    if (!d) return '—';
    return new Intl.DateTimeFormat('fr-CI', { timeZone: 'Africa/Abidjan', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(d));
  };

  const toggleTournament = (id: string) => {
    setExpandedTournaments(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const toggleAthlete = (key: string) => {
    setExpandedAthletes(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  };

  const TABS = [
    { id: 'rankings',    label: 'Classements',       icon: <Trophy className="w-4 h-4" /> },
    { id: 'brackets',   label: 'Résultats Brackets', icon: <Shield className="w-4 h-4" /> },
    { id: 'progression',label: 'Progression',        icon: <TrendingUp className="w-4 h-4" /> },
    { id: 'clubs',      label: 'Palmarès Clubs',     icon: <Award className="w-4 h-4" /> },
    { id: 'history',    label: 'Historique',         icon: <Globe className="w-4 h-4" /> },
    { id: 'athletes',   label: 'Athlètes',           icon: <Medal className="w-4 h-4" /> },
  ] as const;

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 py-8">
        {/* ── Header ── */}
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-yellow-400 to-orange-500 flex items-center justify-center shadow">
              <Trophy className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-slate-800">Résultats Tournoi — Public</h1>
              <p className="text-sm text-slate-500">Classements finaux, brackets & progression des athlètes</p>
            </div>
          </div>
        </div>

        {/* ── Competition Selector ── */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 mb-6">
          <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center">
            <div className="flex items-center gap-2 shrink-0">
              <Globe className="w-4 h-4 text-slate-400" />
              <span className="text-sm font-semibold text-slate-700">Compétition :</span>
            </div>
            {loadingComps ? (
              <div className="flex items-center gap-2 text-slate-400 text-sm"><Loader2 className="w-4 h-4 animate-spin" /> Chargement…</div>
            ) : (
              <select
                value={selectedCompId}
                onChange={e => handleCompChange(e.target.value)}
                className="flex-1 border border-slate-200 rounded-lg px-3 py-2 text-sm text-slate-700 bg-white focus:outline-none focus:ring-2 focus:ring-yellow-400"
              >
                <option value="">— Sélectionner une compétition —</option>
                {competitions.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.name}{c.city ? ` — ${c.city}` : ''}{c.date_start ? ` (${formatDate(c.date_start)})` : ''}
                  </option>
                ))}
              </select>
            )}
            <button
              onClick={() => selectedCompId && loadResults(selectedCompId)}
              disabled={loading || !selectedCompId}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 text-sm font-medium transition-colors disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              Actualiser
            </button>
          </div>

          {selectedComp && (
            <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap gap-3 text-xs text-slate-500">
              {selectedComp.comp_type && <span className="bg-slate-100 px-2 py-0.5 rounded-full font-medium">{selectedComp.comp_type}</span>}
              {selectedComp.city && <span>📍 {selectedComp.city}</span>}
              {selectedComp.date_start && <span>📅 {formatDate(selectedComp.date_start)}{selectedComp.date_end ? ` → ${formatDate(selectedComp.date_end)}` : ''}</span>}
              <span className={`px-2 py-0.5 rounded-full font-semibold ${selectedComp.status === 'completed' || selectedComp.status === 'archived' ? 'bg-green-100 text-green-700' : 'bg-blue-100 text-blue-700'}`}>
                {selectedComp.status}
              </span>
            </div>
          )}

          {canExport && selectedComp && (
            <div className="mt-3 pt-3 border-t border-slate-100 flex flex-col lg:flex-row lg:items-center gap-3">
              <div className="flex items-center gap-2 shrink-0">
                <Download className="w-4 h-4 text-slate-400" />
                <span className="text-sm font-semibold text-slate-700">Exporter :</span>
              </div>
              <select
                value={exportDataset}
                onChange={e => setExportDataset(e.target.value as ExportDataset)}
                className="border border-slate-200 rounded-lg px-3 py-2 text-sm text-slate-700 bg-white focus:outline-none focus:ring-2 focus:ring-yellow-400"
              >
                <option value="standings">Classements finaux</option>
                <option value="medals">Médaillés</option>
                <option value="athletes">Fiches athlètes</option>
              </select>
              <div className="flex flex-wrap gap-2">
                {([
                  { fmt: 'pdf', label: 'PDF', icon: <FileText className="w-4 h-4 text-red-500" /> },
                  { fmt: 'excel', label: 'Excel', icon: <FileSpreadsheet className="w-4 h-4 text-green-600" /> },
                  { fmt: 'json', label: 'JSON', icon: <FileJson className="w-4 h-4 text-blue-600" /> },
                ] as { fmt: ExportFormat; label: string; icon: React.ReactNode }[]).map(opt => (
                  <button
                    key={opt.fmt}
                    onClick={() => handleExport(opt.fmt)}
                    disabled={standings.length === 0 || exportingFormat !== null}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-sm font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {exportingFormat === opt.fmt ? <Loader2 className="w-4 h-4 animate-spin" /> : opt.icon}
                    {opt.label}
                  </button>
                ))}
              </div>
              {standings.length === 0 && !loading && (
                <span className="text-xs text-slate-400">Aucun résultat final disponible pour cette compétition.</span>
              )}
            </div>
          )}
        </div>

        {/* ── Stats Row ── */}
        {selectedCompId && !loading && activeTab !== 'history' && activeTab !== 'athletes' && (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 mb-6">
            <StatCard icon={<Users className="w-5 h-5 text-blue-600" />}   label="Athlètes"   value={stats.totalAthletes}   color="bg-blue-50" />
            <StatCard icon={<Hash className="w-5 h-5 text-violet-600" />}  label="Catégories" value={stats.totalCategories} color="bg-violet-50" />
            <StatCard icon={<Medal className="w-5 h-5 text-yellow-600" />} label="Médailles"  value={stats.totalMedals}    color="bg-yellow-50" />
            <StatCard icon={<Shield className="w-5 h-5 text-slate-600" />} label="Clubs"      value={stats.totalClubs}     color="bg-slate-100" />
            <StatCard icon={<Target className="w-5 h-5 text-green-600" />} label="Pools terminées" value={`${stats.completedPools}/${stats.totalPools}`} color="bg-green-50" />
            <StatCard icon={<Activity className="w-5 h-5 text-orange-600" />} label="Disciplines" value={new Set(standings.map(s => s.discipline)).size} color="bg-orange-50" />
          </div>
        )}

        {/* ── Tabs ── */}
        <div className="flex gap-1 bg-white border border-slate-200 rounded-xl p-1 mb-6 shadow-sm overflow-x-auto">
          {TABS.map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-all whitespace-nowrap ${
                activeTab === tab.id
                  ? 'bg-yellow-500 text-white shadow'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {tab.icon}
              {tab.label}
            </button>
          ))}
        </div>

        {/* ── Filters (Rankings & Progression tabs) ── */}
        {(activeTab === 'rankings' || activeTab === 'progression') && (
          <div className="flex flex-col sm:flex-row gap-3 mb-5">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                type="text"
                placeholder="Rechercher athlète, club, catégorie…"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-4 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-yellow-400 bg-white"
              />
            </div>
            <div className="flex gap-2 flex-wrap">
              {(['all', 'kyorugi', 'poomsae', 'casse'] as Discipline[]).map(d => (
                <button
                  key={d}
                  onClick={() => setDisciplineFilter(d)}
                  className={`px-3 py-2 rounded-lg text-xs font-semibold border transition-all ${
                    disciplineFilter === d
                      ? 'bg-yellow-500 text-white border-yellow-500' :'bg-white text-slate-600 border-slate-200 hover:border-yellow-300'
                  }`}
                >
                  {d === 'all' ? 'Toutes' : d === 'kyorugi' ? '🥊 Kyorugi' : d === 'poomsae' ? '🌀 Poomsae' : '🪵 Casse'}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* ── Loading ── */}
        {loading && activeTab !== 'history' && activeTab !== 'athletes' && (
          <div className="flex items-center justify-center py-20 text-slate-400">
            <Loader2 className="w-8 h-8 animate-spin mr-3" />
            <span className="text-base">Chargement des résultats…</span>
          </div>
        )}

        {/* ── No competition selected ── */}
        {!loading && !selectedCompId && activeTab !== 'history' && activeTab !== 'athletes' && (
          <div className="text-center py-20 text-slate-400">
            <Trophy className="w-12 h-12 mx-auto mb-3 opacity-30" />
            <p className="text-base font-medium">Sélectionnez une compétition pour voir les résultats</p>
          </div>
        )}

        {/* ── TAB: Rankings ── */}
        {!loading && selectedCompId && activeTab === 'rankings' && (
          <div className="space-y-4">
            {categoryGroups.length === 0 ? (
              <div className="text-center py-16 text-slate-400">
                <BarChart2 className="w-10 h-10 mx-auto mb-3 opacity-30" />
                <p className="font-medium">Aucun classement disponible pour cette compétition</p>
                <p className="text-sm mt-1">Les résultats seront publiés après la fin du tournoi</p>
              </div>
            ) : (
              categoryGroups.map(grp => {
                const isOpen = expandedCategories.has(grp.key);
                const discCfg = DISCIPLINE_CONFIG[grp.discipline] ?? DISCIPLINE_CONFIG['Kyorugi'];
                return (
                  <div key={grp.key} className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                    {/* Category Header */}
                    <button
                      onClick={() => toggleCategory(grp.key)}
                      className="w-full flex items-center justify-between px-5 py-4 hover:bg-slate-50 transition-colors"
                    >
                      <div className="flex items-center gap-3 flex-wrap">
                        <DisciplineBadge discipline={grp.discipline} />
                        <span className="font-semibold text-slate-800 text-sm">{grp.category_name}</span>
                        {grp.weight_category && (
                          <span className="text-xs text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">{grp.weight_category}</span>
                        )}
                        {grp.belt_grade && (
                          <span className="text-xs text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">{grp.belt_grade}</span>
                        )}
                        <span className="text-xs text-slate-400">{grp.rows.length} athlète{grp.rows.length > 1 ? 's' : ''}</span>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        {/* Podium preview */}
                        <div className="hidden sm:flex items-center gap-1.5">
                          {grp.gold && <span className="text-xs text-yellow-700 font-medium">🥇 {grp.gold.athlete_name}</span>}
                          {grp.silver && <span className="text-xs text-slate-500">🥈 {grp.silver.athlete_name}</span>}
                        </div>
                        {isOpen ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
                      </div>
                    </button>

                    {/* Podium Row */}
                    {!isOpen && (grp.gold || grp.silver || grp.bronze) && (
                      <div className={`px-5 pb-4 grid grid-cols-1 sm:grid-cols-3 gap-3`}>
                        {[grp.gold, grp.silver, grp.bronze].map((winner, idx) => {
                          if (!winner) return null;
                          const medals: MedalType[] = ['gold', 'silver', 'bronze'];
                          const medal = medals[idx];
                          const cfg = medal ? MEDAL_CONFIG[medal] : null;
                          return (
                            <div key={idx} className={`flex items-center gap-3 rounded-lg border p-3 ${cfg?.bg ?? 'bg-slate-50'} ${cfg?.border ?? 'border-slate-200'}`}>
                              <RankBadge rank={idx + 1} />
                              <div className="min-w-0">
                                <p className="font-semibold text-slate-800 text-sm truncate">{winner.athlete_name}</p>
                                <p className="text-xs text-slate-500 truncate">{winner.club_name}</p>
                                {winner.total_score !== null && (
                                  <p className="text-xs font-medium text-slate-600 mt-0.5">Score: {winner.total_score}</p>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Full Rankings Table */}
                    {isOpen && (
                      <div className="border-t border-slate-100">
                        <table className="w-full text-sm">
                          <thead className="bg-slate-50">
                            <tr>
                              <th className="px-4 py-2.5 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">Rang</th>
                              <th className="px-4 py-2.5 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">Athlète</th>
                              <th className="px-4 py-2.5 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide hidden sm:table-cell">Club</th>
                              <th className="px-4 py-2.5 text-center text-xs font-semibold text-slate-500 uppercase tracking-wide">Médaille</th>
                              <th className="px-4 py-2.5 text-right text-xs font-semibold text-slate-500 uppercase tracking-wide hidden md:table-cell">Score</th>
                              <th className="px-4 py-2.5 text-right text-xs font-semibold text-slate-500 uppercase tracking-wide hidden md:table-cell">Points</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {grp.rows.map(row => (
                              <tr key={row.id} className={`hover:bg-slate-50 transition-colors ${row.medal === 'gold' ? 'bg-yellow-50/40' : row.medal === 'silver' ? 'bg-slate-50/60' : row.medal === 'bronze' ? 'bg-orange-50/40' : ''}`}>
                                <td className="px-4 py-3">
                                  <RankBadge rank={row.final_rank} />
                                </td>
                                <td className="px-4 py-3">
                                  <p className="font-semibold text-slate-800">{row.athlete_name}</p>
                                  <p className="text-xs text-slate-500 sm:hidden">{row.club_name}</p>
                                </td>
                                <td className="px-4 py-3 text-slate-600 hidden sm:table-cell">{row.club_name}</td>
                                <td className="px-4 py-3 text-center">
                                  <MedalBadge medal={row.medal} />
                                </td>
                                <td className="px-4 py-3 text-right text-slate-600 font-mono text-xs hidden md:table-cell">
                                  {row.total_score !== null ? row.total_score : '—'}
                                </td>
                                <td className="px-4 py-3 text-right hidden md:table-cell">
                                  {row.ranking_points_awarded > 0 && (
                                    <span className="text-xs font-semibold text-blue-600 bg-blue-50 px-2 py-0.5 rounded-full">
                                      +{row.ranking_points_awarded} pts
                                    </span>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* ── TAB: Brackets ── */}
        {!loading && selectedCompId && activeTab === 'brackets' && (
          <div className="space-y-4">
            {bracketResults.length === 0 ? (
              <div className="text-center py-16 text-slate-400">
                <Shield className="w-10 h-10 mx-auto mb-3 opacity-30" />
                <p className="font-medium">Aucun bracket disponible pour cette compétition</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {bracketResults.map(pool => {
                  const discCfg = DISCIPLINE_CONFIG[pool.discipline] ?? DISCIPLINE_CONFIG['Kyorugi'];
                  const isCompleted = pool.bracket_status === 'completed';
                  const isActive = pool.bracket_status === 'active';
                  return (
                    <div key={pool.id} className={`bg-white rounded-xl border shadow-sm overflow-hidden ${isCompleted ? 'border-green-200' : isActive ? 'border-blue-200' : 'border-slate-200'}`}>
                      <div className={`px-4 py-3 border-b ${isCompleted ? 'bg-green-50 border-green-100' : isActive ? 'bg-blue-50 border-blue-100' : 'bg-slate-50 border-slate-100'}`}>
                        <div className="flex items-center justify-between">
                          <DisciplineBadge discipline={pool.discipline} />
                          <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                            isCompleted ? 'bg-green-100 text-green-700' : isActive ?'bg-blue-100 text-blue-700': 'bg-slate-100 text-slate-600'
                          }`}>
                            {isCompleted ? '✓ Terminé' : isActive ? '⚡ En cours' : pool.bracket_status}
                          </span>
                        </div>
                        <h3 className="font-bold text-slate-800 mt-2 text-sm">{pool.pool_label}</h3>
                      </div>
                      <div className="px-4 py-3 space-y-2">
                        <div className="flex items-center justify-between text-xs text-slate-500">
                          <span>Catégorie d'âge</span>
                          <span className="font-medium text-slate-700">{pool.age_category || '—'}</span>
                        </div>
                        <div className="flex items-center justify-between text-xs text-slate-500">
                          <span>Genre</span>
                          <span className="font-medium text-slate-700">{pool.gender === 'M' ? '♂ Masculin' : pool.gender === 'F' ? '♀ Féminin' : pool.gender || '—'}</span>
                        </div>
                        {(pool.weight_min !== null || pool.weight_max !== null) && (
                          <div className="flex items-center justify-between text-xs text-slate-500">
                            <span>Catégorie poids</span>
                            <span className="font-medium text-slate-700">
                              {pool.weight_min !== null && pool.weight_max !== null
                                ? `${pool.weight_min}–${pool.weight_max} kg`
                                : pool.weight_min !== null ? `+${pool.weight_min} kg`
                                : pool.weight_max !== null ? `–${pool.weight_max} kg` : '—'}
                            </span>
                          </div>
                        )}
                        <div className="flex items-center justify-between text-xs text-slate-500">
                          <span>Athlètes</span>
                          <span className="font-semibold text-slate-700 flex items-center gap-1">
                            <Users className="w-3 h-3" /> {pool.athlete_count}
                          </span>
                        </div>
                      </div>
                      {isCompleted && (
                        <div className="px-4 pb-3">
                          {/* Show winner from standings if available */}
                          {(() => {
                            const winner = standings.find(s =>
                              s.category_name === pool.pool_label && s.final_rank === 1
                            );
                            if (!winner) return null;
                            return (
                              <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-2.5 flex items-center gap-2">
                                <span className="text-lg">🥇</span>
                                <div className="min-w-0">
                                  <p className="font-bold text-yellow-800 text-xs truncate">{winner.athlete_name}</p>
                                  <p className="text-yellow-600 text-xs truncate">{winner.club_name}</p>
                                </div>
                              </div>
                            );
                          })()}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ── TAB: Progression ── */}
        {!loading && selectedCompId && activeTab === 'progression' && (
          <div className="space-y-4">
            {performanceEntries.length === 0 ? (
              <div className="text-center py-16 text-slate-400">
                <TrendingUp className="w-10 h-10 mx-auto mb-3 opacity-30" />
                <p className="font-medium">Aucune donnée de progression disponible</p>
                <p className="text-sm mt-1">Les médaillés et leurs points de classement s'afficheront ici</p>
              </div>
            ) : (
              <>
                <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-100 flex items-center gap-2">
                    <TrendingUp className="w-5 h-5 text-blue-600" />
                    <h2 className="font-bold text-slate-800">Progression des Performances — Médaillés</h2>
                    <span className="ml-auto text-xs text-slate-400 bg-slate-100 px-2 py-0.5 rounded-full">{performanceEntries.length} résultats</span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-slate-50">
                        <tr>
                          <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">Athlète</th>
                          <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide hidden sm:table-cell">Club</th>
                          <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">Discipline</th>
                          <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide hidden md:table-cell">Catégorie</th>
                          <th className="px-4 py-3 text-center text-xs font-semibold text-slate-500 uppercase tracking-wide">Rang</th>
                          <th className="px-4 py-3 text-center text-xs font-semibold text-slate-500 uppercase tracking-wide">Médaille</th>
                          <th className="px-4 py-3 text-right text-xs font-semibold text-slate-500 uppercase tracking-wide">Points</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {performanceEntries.map((entry, idx) => (
                          <tr key={idx} className={`hover:bg-slate-50 transition-colors ${entry.medal === 'gold' ? 'bg-yellow-50/30' : entry.medal === 'silver' ? 'bg-slate-50/50' : entry.medal === 'bronze' ? 'bg-orange-50/30' : ''}`}>
                            <td className="px-4 py-3">
                              <p className="font-semibold text-slate-800">{entry.athlete_name}</p>
                              <p className="text-xs text-slate-500 sm:hidden">{entry.club_name}</p>
                            </td>
                            <td className="px-4 py-3 text-slate-600 hidden sm:table-cell">{entry.club_name}</td>
                            <td className="px-4 py-3"><DisciplineBadge discipline={entry.discipline} /></td>
                            <td className="px-4 py-3 text-slate-600 text-xs hidden md:table-cell">{entry.category_name}</td>
                            <td className="px-4 py-3 text-center"><RankBadge rank={entry.final_rank} /></td>
                            <td className="px-4 py-3 text-center"><MedalBadge medal={entry.medal} /></td>
                            <td className="px-4 py-3 text-right">
                              {entry.ranking_points_awarded > 0 ? (
                                <span className="inline-flex items-center gap-1 text-xs font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-full">
                                  <TrendingUp className="w-3 h-3" />+{entry.ranking_points_awarded}
                                </span>
                              ) : <span className="text-slate-400 text-xs">—</span>}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Points distribution by discipline */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  {(['kyorugi', 'poomsae', 'casse'] as const).map(disc => {
                    const discEntries = performanceEntries.filter(e => e.discipline?.toLowerCase() === disc);
                    if (discEntries.length === 0) return null;
                    const totalPts = discEntries.reduce((s, e) => s + (e.ranking_points_awarded ?? 0), 0);
                    const cfg = DISCIPLINE_CONFIG[disc];
                    return (
                      <div key={disc} className={`rounded-xl border p-4 ${cfg.bg} ${cfg.border}`}>
                        <div className="flex items-center gap-2 mb-3">
                          <span className="text-xl">{cfg.icon}</span>
                          <span className={`font-bold text-sm ${cfg.color}`}>{cfg.label}</span>
                        </div>
                        <div className="space-y-1.5">
                          <div className="flex justify-between text-xs">
                            <span className="text-slate-500">Médaillés</span>
                            <span className="font-semibold text-slate-700">{discEntries.length}</span>
                          </div>
                          <div className="flex justify-between text-xs">
                            <span className="text-slate-500">Points distribués</span>
                            <span className={`font-bold ${cfg.color}`}>{totalPts} pts</span>
                          </div>
                          <div className="flex justify-between text-xs">
                            <span className="text-slate-500">Ors</span>
                            <span className="font-semibold text-yellow-700">{discEntries.filter(e => e.medal === 'gold').length} 🥇</span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        )}

        {/* ── TAB: Club Rankings ── */}
        {!loading && selectedCompId && activeTab === 'clubs' && (
          <div className="space-y-4">
            {clubSummaries.length === 0 ? (
              <div className="text-center py-16 text-slate-400">
                <Award className="w-10 h-10 mx-auto mb-3 opacity-30" />
                <p className="font-medium">Aucun palmarès disponible</p>
              </div>
            ) : (
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-100 flex items-center gap-2">
                  <Award className="w-5 h-5 text-yellow-600" />
                  <h2 className="font-bold text-slate-800">Palmarès par Club</h2>
                  <span className="ml-auto text-xs text-slate-400 bg-slate-100 px-2 py-0.5 rounded-full">{clubSummaries.length} clubs</span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50">
                      <tr>
                        <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide w-10">#</th>
                        <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">Club</th>
                        <th className="px-4 py-3 text-center text-xs font-semibold text-slate-500 uppercase tracking-wide">🥇</th>
                        <th className="px-4 py-3 text-center text-xs font-semibold text-slate-500 uppercase tracking-wide">🥈</th>
                        <th className="px-4 py-3 text-center text-xs font-semibold text-slate-500 uppercase tracking-wide">🥉</th>
                        <th className="px-4 py-3 text-center text-xs font-semibold text-slate-500 uppercase tracking-wide hidden sm:table-cell">Total</th>
                        <th className="px-4 py-3 text-right text-xs font-semibold text-slate-500 uppercase tracking-wide hidden md:table-cell">Points</th>
                        <th className="px-4 py-3 text-right text-xs font-semibold text-slate-500 uppercase tracking-wide hidden lg:table-cell">Athlètes</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {clubSummaries.map((club, idx) => (
                        <tr key={club.club_name} className={`hover:bg-slate-50 transition-colors ${idx === 0 ? 'bg-yellow-50/40' : idx === 1 ? 'bg-slate-50/60' : idx === 2 ? 'bg-orange-50/30' : ''}`}>
                          <td className="px-4 py-3">
                            <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold ${
                              idx === 0 ? 'bg-yellow-100 text-yellow-700 border-2 border-yellow-300' :
                              idx === 1 ? 'bg-slate-100 text-slate-600 border-2 border-slate-300' :
                              idx === 2 ? 'bg-orange-100 text-orange-700 border-2 border-orange-300': 'bg-slate-100 text-slate-500'
                            }`}>
                              {idx + 1}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-semibold text-slate-800">{club.club_name}</p>
                          </td>
                          <td className="px-4 py-3 text-center">
                            <span className={`font-bold text-sm ${club.gold > 0 ? 'text-yellow-700' : 'text-slate-300'}`}>{club.gold}</span>
                          </td>
                          <td className="px-4 py-3 text-center">
                            <span className={`font-bold text-sm ${club.silver > 0 ? 'text-slate-600' : 'text-slate-300'}`}>{club.silver}</span>
                          </td>
                          <td className="px-4 py-3 text-center">
                            <span className={`font-bold text-sm ${club.bronze > 0 ? 'text-orange-600' : 'text-slate-300'}`}>{club.bronze}</span>
                          </td>
                          <td className="px-4 py-3 text-center hidden sm:table-cell">
                            <span className="font-bold text-slate-700">{club.total_medals}</span>
                          </td>
                          <td className="px-4 py-3 text-right hidden md:table-cell">
                            <span className="text-xs font-semibold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-full">{club.total_points} pts</span>
                          </td>
                          <td className="px-4 py-3 text-right text-slate-500 text-xs hidden lg:table-cell">{club.athletes}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ── TAB: History ── */}
        {activeTab === 'history' && (
          <div className="space-y-4">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                type="text"
                placeholder="Rechercher un tournoi, une ville…"
                value={historySearch}
                onChange={e => setHistorySearch(e.target.value)}
                className="w-full pl-9 pr-4 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-yellow-400 bg-white"
              />
            </div>
            {historyLoading ? (
              <div className="flex items-center justify-center py-16 text-slate-400">
                <Loader2 className="w-6 h-6 animate-spin mr-2" /> Chargement de l&apos;historique…
              </div>
            ) : tournamentRecords.length === 0 ? (
              <div className="text-center py-16 text-slate-400">
                <Globe className="w-10 h-10 mx-auto mb-3 opacity-30" />
                <p className="font-medium">Aucun tournoi terminé dans l&apos;historique</p>
              </div>
            ) : (
              tournamentRecords.map(t => {
                const isOpen = expandedTournaments.has(t.id);
                return (
                  <div key={t.id} className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                    <button
                      onClick={() => toggleTournament(t.id)}
                      className="w-full flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-4 hover:bg-slate-50 transition-colors text-left"
                    >
                      <div className="min-w-0">
                        <p className="font-bold text-slate-800 text-sm truncate">{t.name}</p>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {t.city ? `📍 ${t.city} · ` : ''}{t.date ? `📅 ${formatDate(t.date)}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-4 shrink-0 text-xs">
                        <span className="text-slate-500 flex items-center gap-1"><Users className="w-3 h-3" />{t.athletes}</span>
                        <span className="text-slate-500 flex items-center gap-1"><Hash className="w-3 h-3" />{t.categories}</span>
                        <span className="font-semibold text-yellow-700">🥇 {t.gold}</span>
                        <span className="font-semibold text-slate-600">🥈 {t.silver}</span>
                        <span className="font-semibold text-orange-600">🥉 {t.bronze}</span>
                        {isOpen ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
                      </div>
                    </button>
                    {isOpen && (
                      <div className="border-t border-slate-100 px-5 py-4 space-y-3">
                        {t.topClub && (
                          <p className="text-xs text-slate-600">
                            <span className="font-semibold">Meilleur club (ors) :</span> {t.topClub}
                          </p>
                        )}
                        {t.champions.length === 0 ? (
                          <p className="text-xs text-slate-400">Aucun champion enregistré pour ce tournoi</p>
                        ) : (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {t.champions.map((ch, i) => (
                              <div key={i} className="flex items-center gap-2 rounded-lg border border-yellow-200 bg-yellow-50 p-2.5">
                                <span className="text-lg">🥇</span>
                                <div className="min-w-0">
                                  <p className="font-semibold text-yellow-800 text-xs truncate">{ch.athlete_name}</p>
                                  <p className="text-xs text-yellow-600 truncate">{ch.category_name} · {ch.club_name}</p>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                        <button
                          onClick={() => { handleCompChange(t.id); setActiveTab('rankings'); }}
                          className="text-xs font-semibold text-yellow-700 hover:text-yellow-800 underline"
                        >
                          Voir les classements complets
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* ── TAB: Athlete Achievements ── */}
        {activeTab === 'athletes' && (
          <div className="space-y-4">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                type="text"
                placeholder="Rechercher un athlète ou un club…"
                value={historySearch}
                onChange={e => setHistorySearch(e.target.value)}
                className="w-full pl-9 pr-4 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-yellow-400 bg-white"
              />
            </div>
            {historyLoading ? (
              <div className="flex items-center justify-center py-16 text-slate-400">
                <Loader2 className="w-6 h-6 animate-spin mr-2" /> Chargement des palmarès…
              </div>
            ) : athleteCareers.length === 0 ? (
              <div className="text-center py-16 text-slate-400">
                <Medal className="w-10 h-10 mx-auto mb-3 opacity-30" />
                <p className="font-medium">Aucun palmarès athlète disponible</p>
              </div>
            ) : (
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden divide-y divide-slate-100">
                {athleteCareers.map((a, idx) => {
                  const key = `${a.athlete_name}__${a.club_name ?? ''}`;
                  const isOpen = expandedAthletes.has(key);
                  return (
                    <div key={key}>
                      <button
                        onClick={() => toggleAthlete(key)}
                        className="w-full flex items-center justify-between gap-3 px-5 py-3 hover:bg-slate-50 transition-colors text-left"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-7 h-7 rounded-full bg-slate-100 text-slate-600 text-xs font-bold flex items-center justify-center shrink-0">{idx + 1}</div>
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-800 text-sm truncate">{a.athlete_name}</p>
                            <p className="text-xs text-slate-500 truncate">{a.club_name} · {a.tournaments} tournoi{a.tournaments > 1 ? 's' : ''}</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-3 shrink-0 text-xs">
                          <span className="font-semibold text-yellow-700">🥇 {a.gold}</span>
                          <span className="font-semibold text-slate-600">🥈 {a.silver}</span>
                          <span className="font-semibold text-orange-600">🥉 {a.bronze}</span>
                          <span className="hidden sm:inline font-semibold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-full">{a.total_points} pts</span>
                          {isOpen ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
                        </div>
                      </button>
                      {isOpen && (
                        <div className="bg-slate-50 px-5 py-3 overflow-x-auto">
                          <table className="w-full text-xs">
                            <thead>
                              <tr className="text-slate-500 text-left">
                                <th className="py-1.5 pr-3 font-semibold">Tournoi</th>
                                <th className="py-1.5 pr-3 font-semibold">Catégorie</th>
                                <th className="py-1.5 pr-3 font-semibold text-center">Rang</th>
                                <th className="py-1.5 pr-3 font-semibold text-center">Médaille</th>
                                <th className="py-1.5 font-semibold text-right">Points</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200">
                              {a.results.map((r, i) => (
                                <tr key={i}>
                                  <td className="py-1.5 pr-3 text-slate-700">{r.competition_name}</td>
                                  <td className="py-1.5 pr-3 text-slate-600">{r.category_name}</td>
                                  <td className="py-1.5 pr-3 text-center text-slate-700 font-semibold">{r.final_rank}</td>
                                  <td className="py-1.5 pr-3 text-center"><MedalBadge medal={r.medal} /></td>
                                  <td className="py-1.5 text-right text-blue-700 font-semibold">{r.ranking_points_awarded > 0 ? `+${r.ranking_points_awarded}` : '—'}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
